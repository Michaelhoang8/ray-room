# Odd socks

It's early, it's dark, and there's one old lamp by the bed. You pair up sixteen socks. Then you open the curtains, and half of them don't match.

![Sixteen knitted socks on a sheet. They get paired up by lamplight, the curtains open, and four of the eight pairs turn out to be different colours](docs/images/odd-socks.webp)

**Try it:** download [`socks/index.html`](socks/index.html) and open it. Nothing to install, and it works with the internet off.

It isn't a trick of the picture. Cloth sends back a whole pattern of light, and your eyes boil it down to three numbers. Two different patterns can come to the same three under one lamp and not under another. Here's how far apart the look-alikes are, where about 1 is the least most people can see:

| Light | Grey | Rose | Blue | Mustard |
| --- | ---: | ---: | ---: | ---: |
| Old bulb | 0 | 0 | 0 | 0 |
| Shop tube | 4.3 | 7.9 | 7.4 | 3.3 |
| White LED | 7.9 | 7.5 | 7.1 | 5.4 |
| Daylight | 14.2 | 11.8 | 10.8 | 9.3 |

Clothes makers, car makers and dentists all check their colours under several lamps for this reason.

The picture is worked out by a [C++ program](socks/laundry.cpp) that follows light around the sheet in 15 colours instead of the usual three. That means the lamp can be changed afterwards, instantly, without drawing anything again.

## Ray Room

![A copper knot drawn with light, beside controls for the camera, lamp and material](docs/images/ray-room.webp)

The second part draws pictures the same way, live in your browser, one ray at a time. Turn the camera, move the lamp, change copper for chalk, and watch it come up out of the speckle. It takes about half a minute.

You only need Python 3.10 or newer:

```sh
python run.py --port 8893
```

Then open http://127.0.0.1:8893. The socks are at `/socks`.

- **It shows its working.** See how many rays it took, or look at any single dot.
- **It races itself.** Three ways of finding what a ray hits draw the same picture. One of them checks about 900 times as many shapes, and all three have to agree on every dot.
- **The same settings always give the same picture**, down to the last digit.

## Good to know

<details>
<summary>Where the colours come from</summary>

The six lamps are the standard ones published by the CIE, which looks after how the world measures light and colour. Each sock is a blend of up to three of 99 real materials the CIE measured. [`socks/blend.py`](socks/blend.py) picks the blends so they match under the bulb and differ as much as they can in daylight. Real socks do this too, just not usually so badly.

</details>

<details>
<summary>What it leaves out</summary>

Nothing here is shiny in a realistic way: copper and cobalt are colours with some mirror mixed in, not measured metals. There's no glass, no patterns on surfaces and no cleaning up of speckle. Light stops after a set number of bounces, so very deep corners come out slightly dark.

Your screen makes every colour from three of its own. It shows what your eye would make of each lamp, not the lamp's real light.

</details>

<details>
<summary>Drawing the socks again</summary>

```sh
g++ -O3 -march=native -ffast-math -std=c++20 -pthread socks/laundry.cpp -o laundry
./laundry socks/scene.txt out 960 720 400
python socks/pack.py out 960 720
node socks/build.mjs
```

It follows 276 million paths, which takes a few minutes. Your picture will have slightly different speckle from the one here.

</details>

[How it's built](docs/ARCHITECTURE.md), [running it and sorting out problems](docs/RUNBOOK.md), [where things came from](docs/PROVENANCE.md)

## Checking it

```sh
node --test
npm run check
python -m unittest discover -s tests -v
node scripts/oracle-fixture.mjs && python scripts/oracle.py
./laundry --check
```

The colour sums are checked against published test pairs and a separate colour library. The C++ program has to pass the white furnace test: a perfectly white sock in a perfectly white room must disappear. A second renderer in Python checks 1,600 rays and 100,000 samples of lamplight against the one in the browser.

## Licences

Code: [MIT](LICENSE). Lamps and measured materials: CIE, through [Colour](https://github.com/colour-science/colour) 0.4.7 (BSD-3-Clause). Fonts: Paytone One and Red Hat Text, OFL, with their licences beside them.
