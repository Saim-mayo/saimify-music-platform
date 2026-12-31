# The songs of the demo

There are two kinds:

- **Known songs** play in the YouTube player. They come first everywhere.
- **Free songs** are uploaded files. They show what YouTube does not allow: playing while the
  screen is off, downloads, albums and songs for a paid plan.

## Known songs, through YouTube

[`backend/demo/youtube.json`](../backend/demo/youtube.json) lists videos of official channels,
with their singer and genre. No audio or video is copied. Title and picture come from YouTube.
From the `backend` folder:

```bash
node src/scripts/addYoutubeSongs.js          # only shows what it would add
node src/scripts/addYoutubeSongs.js --write  # adds them to the database of MONGO_URI
```

## Free songs

This is public domain music from the
[Free Music Archive](https://freemusicarchive.org/), released by its artists
under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The artist pages were made for
this demo, the artists themselves have nothing to do with Saimify. The covers
were drawn for this project.

| Artist | Album | Songs |
|---|---|---|
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | After Dark | [Skill Test](https://freemusicarchive.org/music/holiznacc0/after-dark/skill-test/), [Wolf](https://freemusicarchive.org/music/holiznacc0/after-dark/wolf-1/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Spring Woke Me Up | [Hope On Repeat](https://freemusicarchive.org/music/holiznacc0/spring-woke-me-up/hope-on-repeat/), [Toy Box](https://freemusicarchive.org/music/holiznacc0/spring-woke-me-up/toy-box/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Nature Spirit | [Kodama](https://freemusicarchive.org/music/holiznacc0/nature-spirit/kodama/), [Kitsune](https://freemusicarchive.org/music/holiznacc0/nature-spirit/kitsune/) |
| [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0/) | Public Domain Lofi | [Bubbles](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/bubbles-lofi-bright-relaxed/), [Doodles](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/doodles-lofi-happy-mp3/), [Calm Currents](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/calm-currents-lofi-relax-calm/), [Tokyo Sunset](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/tokyo-sunset-lofi-peaceful-soft/) |
| [Komiku](https://freemusicarchive.org/music/Komiku/) | Helice Awesome Dance Adventure !! | [Rosa's Theme](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/rosas-theme/), [The Test](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/the-test/), [Cliff Road Fight](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/cliff-road-fight/), [A calm moment to remember before taking the dangerous road](https://freemusicarchive.org/music/Komiku/Helice_Awesome_Dance_Adventure_/a-calm-moment-to-remember-before-taking-the-dangerous-road/) |

[`backend/demo/catalog.json`](../backend/demo/catalog.json) lists them. To load them into your own database,
download the songs, name the files after the `slug` in the catalog
(`bubbles.mp3`) and run this from the `backend` folder:

```bash
node src/scripts/seedDemoData.js <folder with the mp3 files>
```

Set `DEMO_ARTIST_PASSWORD` first if you want to log in as one of the artists.
