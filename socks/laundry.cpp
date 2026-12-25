// Sixteen socks on a sheet, path traced in fifteen colours of light at once instead of red, green and blue.
//
//   g++ -O3 -march=native -std=c++20 -pthread socks/laundry.cpp -o laundry
//   ./laundry socks/scene.txt out 960 720 256
//   ./laundry --check
//
// For every pixel it works out how much of each band of light gets from the lamp to the camera. Multiply by any
// lamp's spectrum afterwards and you have the picture under that lamp, without tracing anything again.
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <numbers>
#include <string>
#include <thread>
#include <vector>

constexpr int BANDS = 15;
constexpr float PI = std::numbers::pi_v<float>;

struct Vec {
    float x = 0, y = 0, z = 0;
    Vec operator+(Vec o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec operator-(Vec o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec operator*(float s) const { return {x * s, y * s, z * s}; }
};
float dot(Vec a, Vec b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
Vec cross(Vec a, Vec b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
Vec unit(Vec a) { return a * (1 / std::sqrt(dot(a, a))); }

using Light = std::array<float, BANDS>;

struct Dice {
    uint64_t s;
    float roll() {
        s += 0x9e3779b97f4a7c15ull;
        uint64_t z = s;
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
        return float((z ^ (z >> 31)) >> 40) * 0x1p-24f;
    }
};

struct Sock {
    float x, z, turn, side;  // where it lies, which way up the leg points, and left or right foot
    int cloth;
    float cos = 1, sin = 0;
};

struct Scene {
    std::vector<Light> cloth;  // the last one is the sheet
    std::vector<Sock> socks;
    bool wrinkles = true;
};

constexpr float THICK = 0.17f, REACH = 0.86f;

float capsule(float px, float pz, float ax, float az, float bx, float bz, float r) {
    float ux = bx - ax, uz = bz - az, t = std::clamp(((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz), 0.f, 1.f);
    return std::hypot(px - ax - t * ux, pz - az - t * uz) - r;
}
float blend(float a, float b, float k) {
    float h = std::max(k - std::fabs(a - b), 0.f) / k;
    return std::min(a, b) - h * h * k * 0.25f;
}

/** How far outside a sock a point is. Below nothing means inside. */
float outside(const Sock& s, Vec p) {
    float dx = p.x - s.x, dz = p.z - s.z, x = (dx * s.cos - dz * s.sin) * s.side, z = dx * s.sin + dz * s.cos;
    float leg = capsule(x, z, -0.13f, -0.55f, -0.16f, 0.26f, 0.185f), foot = capsule(x, z, -0.13f, 0.30f, 0.36f, 0.44f, 0.175f);
    float flat = std::max(blend(leg, foot, 0.16f), -0.62f - z);
    float fold = std::clamp((-0.37f - z) * 22, 0.f, 1.f), cuff = 0.024f * fold * fold * (3 - 2 * fold);  // the top is folded over
    float knit = fold * 0.0085f * std::sin(x * 80) + (1 - fold) * 0.0042f * std::sin(x * 105) * std::sin(z * 84);
    float seam = std::exp(-std::pow((x - 0.33f) * 40, 2.f));  // where the toe is sewn on
    constexpr float ROUND = 0.075f;
    float high = std::fabs(p.y - THICK * 0.5f) - (THICK * 0.5f + cuff), a = flat - cuff + ROUND, b = high + ROUND;
    float edge = std::hypot(std::max(a, 0.f), std::max(b, 0.f)) + std::min(std::max(a, b), 0.f) - ROUND;
    return (edge - knit + 0.006f * seam) * 0.66f;
}

struct Hit {
    float t = 1e30f;
    Vec normal;
    int cloth = -1, sock = -1;
};

/** Walk along the ray in steps that can't reach past the nearest sock. */
Hit trace(const Scene& scene, Vec from, Vec way, float limit = 1e30f) {
    Hit hit;
    hit.t = limit;
    constexpr float TOP = THICK + 0.06f;
    if (way.y < -1e-6f) {
        float t = -from.y / way.y;
        if (t > 1e-4f && t < hit.t) {
            hit = {t, {0, 1, 0}, int(scene.cloth.size()) - 1, -1};
            if (scene.wrinkles) {
                Vec p = from + way * t;
                float a = 0.045f * std::cos(p.x * 2.1f + 1.3f * std::sin(p.z * 1.7f)), b = 0.04f * std::cos(p.z * 2.6f + 1.1f * std::sin(p.x * 1.2f + 2));
                hit.normal = unit({a, 1, b});
            }
        }
    }
    float in = 0, out = hit.t;
    if (std::fabs(way.y) > 1e-6f) {
        float a = (TOP - from.y) / way.y, b = -from.y / way.y;
        in = std::max(in, std::min(a, b));
        out = std::min(out, std::max(a, b));
    } else if (from.y > TOP) return hit;
    if (in >= out) return hit;
    for (size_t i = 0; i < scene.socks.size(); i++) {
        const Sock& s = scene.socks[i];
        float ox = from.x - s.x, oz = from.z - s.z, a = way.x * way.x + way.z * way.z, b = ox * way.x + oz * way.z, c = ox * ox + oz * oz - REACH * REACH;
        float near = in, far = std::min(out, hit.t);
        if (a > 1e-9f) {
            float d = b * b - a * c;
            if (d < 0) continue;
            d = std::sqrt(d);
            near = std::max(near, (-b - d) / a);
            far = std::min(far, (-b + d) / a);
        } else if (c > 0) continue;
        for (float t = near; t < far;) {
            float d = outside(s, from + way * t);
            if (d < 6e-4f) {
                Vec p = from + way * t;
                constexpr float E = 1.5e-3f;
                Vec n{outside(s, p + Vec{E, 0, 0}) - outside(s, p - Vec{E, 0, 0}), outside(s, p + Vec{0, E, 0}) - outside(s, p - Vec{0, E, 0}),
                      outside(s, p + Vec{0, 0, E}) - outside(s, p - Vec{0, 0, E})};
                if (dot(n, n) > 0) hit = {t, unit(n), s.cloth, int(i)};
                break;
            }
            t += std::max(d, 8e-4f);
        }
    }
    return hit;
}

// A big soft window, and a little light from everywhere else.
constexpr Vec WINDOW{-4.6f, 4.4f, -2.2f}, WU{0.9f, 1.5f, -0.4f}, WV{-0.6f, 0.4f, 2.4f};
constexpr float GLOW = 6.6f, SKY = 0.36f;

Light radiance(const Scene& scene, Vec from, Vec way, Dice& dice, int* sock, bool furnace) {
    Light sum{}, left;
    left.fill(1);
    const Vec face = cross(WU, WV);
    const float area = 4 * std::sqrt(dot(face, face));
    const Vec out = unit(face);
    for (int depth = 0; depth < 8; depth++) {
        Hit hit = trace(scene, from, way);
        if (depth == 0 && sock) *sock = hit.sock;
        if (hit.cloth < 0) {
            float sky = furnace ? 1.f : SKY;
            for (int k = 0; k < BANDS; k++) sum[k] += left[k] * sky;
            break;
        }
        const Light& cloth = scene.cloth[hit.cloth];
        Vec n = dot(hit.normal, way) < 0 ? hit.normal : hit.normal * -1, p = from + way * hit.t + n * 2.5e-3f;
        for (int k = 0; k < BANDS; k++) left[k] *= cloth[k];
        if (!furnace) {
            Vec to = WINDOW + WU * (2 * dice.roll() - 1) + WV * (2 * dice.roll() - 1) - p;
            float far = std::sqrt(dot(to, to));
            to = to * (1 / far);
            float facing = dot(n, to), square = std::fabs(dot(out, to));
            if (facing > 0 && trace(scene, p, to, far).cloth < 0) {
                float w = GLOW * facing * square * area / (PI * far * far);
                for (int k = 0; k < BANDS; k++) sum[k] += left[k] * w;
            }
        }
        float u = dice.roll(), v = 2 * PI * dice.roll(), r = std::sqrt(u);
        Vec s = unit(cross(std::fabs(n.y) < 0.9f ? Vec{0, 1, 0} : Vec{1, 0, 0}, n)), q = cross(n, s);
        way = unit(n * std::sqrt(1 - u) + s * (r * std::cos(v)) + q * (r * std::sin(v)));
        from = p;
        if (depth > 2) {
            float keep = std::min(0.95f, *std::max_element(left.begin(), left.end()));
            if (dice.roll() >= keep) break;
            for (float& x : left) x /= keep;
        }
    }
    return sum;
}

Scene load(const char* path) {
    std::ifstream in(path);
    int cloths = 0, socks = 0;
    Scene scene;
    in >> cloths >> socks;
    scene.cloth.resize(cloths);
    for (Light& c : scene.cloth) for (float& x : c) in >> x;
    for (int i = 0; i < socks; i++) {
        Sock s;
        in >> s.x >> s.z >> s.turn >> s.side >> s.cloth;
        s.cos = std::cos(s.turn);
        s.sin = std::sin(s.turn);
        scene.socks.push_back(s);
    }
    if (!in || cloths < 1) throw std::runtime_error("can't read the scene");
    return scene;
}

struct Camera {
    Vec at{0, 7.4f, 2.5f}, look, right, up;
    Camera() {
        look = unit(Vec{0, 0, 0.1f} - at);
        right = unit(cross(look, {0, 1, 0}));
        up = cross(right, look);
    }
    Vec way(float x, float y, int w, int h) const {
        constexpr float WIDE = 0.425f;
        return unit(look + right * ((2 * x / w - 1) * WIDE) + up * ((1 - 2 * y / h) * WIDE * h / w));
    }
};

int check() {
    int bad = 0;
    auto expect = [&](const char* what, bool ok) {
        std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
        bad += !ok;
    };
    // The step it takes must never be longer than the way to the sock, or rays would jump through.
    Sock s{0.2f, -0.1f, 0.7f, -1, 0, std::cos(0.7f), std::sin(0.7f)};
    Dice dice{5};
    float worst = 0;
    for (int i = 0; i < 200000; i++) {
        Vec a{2 * dice.roll() - 1, dice.roll() * 0.6f, 2 * dice.roll() - 1}, b = a + Vec{dice.roll() - 0.5f, dice.roll() - 0.5f, dice.roll() - 0.5f} * 0.2f;
        float far = std::sqrt(dot(b - a, b - a)), change = std::fabs(outside(s, a) - outside(s, b));
        if (far > 0.01f) worst = std::max(worst, change / far);
    }
    std::printf("     longest step %.3f of the way\n", worst);
    expect("steps are never longer than the way there", worst <= 1);
    // The white furnace: perfectly white cloth in perfectly even light has to vanish.
    Scene white;
    white.cloth.assign(2, Light{});
    for (Light& c : white.cloth) c.fill(1);
    white.socks = {s};
    double sum = 0;
    int n = 0;
    Camera camera;
    for (int i = 0; i < 40000; i++) {
        Dice d{uint64_t(i) * 77 + 1};
        Light l = radiance(white, camera.at, camera.way(d.roll() * 100, d.roll() * 75, 100, 75), d, nullptr, true);
        sum += l[7];
        n++;
    }
    // Eight bounces lose a little that is still trapped in the folds.
    std::printf("     furnace %.4f\n", sum / n);
    expect("a white sock in a white room disappears", std::fabs(sum / n - 1) < 0.02);
    // Light only ever adds up in straight proportion, band by band.
    Scene half = white;
    for (Light& c : half.cloth) for (int k = 0; k < BANDS; k++) c[k] = k % 2 ? 0.5f : 0.25f;
    Dice d1{9};
    Light l = radiance(half, camera.at, camera.way(20, 20, 100, 75), d1, nullptr, false);
    bool even = true;
    for (int k = 2; k < BANDS; k++) even &= std::fabs(l[k] - l[k - 2]) < 1e-6f;
    expect("bands with the same cloth get the same light", even && l[1] > l[0]);
    return bad;
}

int main(int argc, char** argv) {
    if (argc > 1 && !std::strcmp(argv[1], "--check")) return check();
    if (argc < 6) return std::fprintf(stderr, "laundry scene.txt out width height samples\n"), 2;
    const Scene scene = load(argv[1]);
    const std::string out = argv[2];
    const int w = std::stoi(argv[3]), h = std::stoi(argv[4]), samples = std::stoi(argv[5]);
    std::vector<float> picture(size_t(w) * h * BANDS);
    std::vector<uint8_t> which(size_t(w) * h);
    const Camera camera;
    std::atomic<int> next = 0;
    auto work = [&] {
        for (int y; (y = next++) < h;) for (int x = 0; x < w; x++) {
            Light sum{};
            int counts[33] = {};
            for (int s = 0; s < samples; s++) {
                Dice dice{(uint64_t(y) * w + x) * 0x100000001b3ull + uint64_t(s) * 0x9e3779b97f4a7c15ull};
                dice.roll();
                int sock = -1;
                Light l = radiance(scene, camera.at, camera.way(x + dice.roll(), y + dice.roll(), w, h), dice, &sock, false);
                for (int k = 0; k < BANDS; k++) sum[k] += l[k];
                counts[sock + 1]++;
            }
            for (int k = 0; k < BANDS; k++) picture[(size_t(y) * w + x) * BANDS + k] = sum[k] / samples;
            which[size_t(y) * w + x] = uint8_t(std::max_element(counts, counts + 33) - counts);
        }
    };
    std::vector<std::thread> crew;
    for (unsigned i = 0; i < std::max(1u, std::thread::hardware_concurrency()); i++) crew.emplace_back(work);
    for (auto& t : crew) t.join();
    std::ofstream(out + ".bands", std::ios::binary).write(reinterpret_cast<char*>(picture.data()), picture.size() * sizeof(float));
    std::ofstream(out + ".which", std::ios::binary).write(reinterpret_cast<char*>(which.data()), which.size());
}
