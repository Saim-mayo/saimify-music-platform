# The songs of the demo

There are two kinds:

- **Known songs** play in the YouTube player. They come first everywhere.
- **Free songs** are uploaded files. They show what YouTube does not allow: playing while the
  screen is off, downloads and albums.

## Known songs, through YouTube

[`backend/demo/youtube.json`](../backend/demo/youtube.json) lists uploads of official channels,
with their singer and genre. No audio or video is copied. Title and picture come from YouTube and
stay as they are, its rules do not allow to cut or cover them.

Most entries are the audio uploads of the labels, on channels with the name "<singer> - Topic". Their
picture is the cover of the album and their title is only the name of the song. The picture of a
music video often has words on it, like "200 million views".

- The order of the list is the order in the app, the best known songs first. The first 20 of a kind
  take turns as the big cover on Home, so a song whose cover is only a logo stands after them.
- `was` is the older upload of the same song. The song in the database gets the new one and keeps
  its likes, its plays and its places in playlists.

From the `backend` folder:

```bash
node src/scripts/addYoutubeSongs.js          # only shows what it would add
node src/scripts/addYoutubeSongs.js --write  # adds them to the database of MONGO_URI
```

## Free songs

Their artists allow everybody to share them, under a Creative Commons licence (CC0, CC BY, CC BY-SA,
CC BY-ND). The songs are unchanged. The covers are the ones of the albums, only made smaller. The
artist pages were made for this app, the artists themselves have nothing to do with Saimify. No song
has a licence with NC ("non commercial"), because the app has plans with a price.

[`backend/demo/catalog.json`](../backend/demo/catalog.json) lists every song with its source.
[`frontend/public/credits.html`](../frontend/public/credits.html) shows the same list with the
licences, and the app links to it. A test compares the two.

To load the songs into your own database, download them and the covers, name the files after
the `slug` in the catalog (`<song>.mp3`, `<album>.jpg`, and `<song>.jpg` for a song with
`"cover": true`) and run this from the `backend` folder:

```bash
node src/scripts/seedDemoData.js <folder with the mp3 files and covers>
```

Set `DEMO_ARTIST_PASSWORD` first if you want to log in as one of the artists.
