# Credits

Everything in the game that this project did not make itself is listed here, with where it came from and its license. Every third-party file below is CC0: the maker gave up all rights, so anyone may use it for anything.

The Yaarbroverse, its characters and their art are not CC0. They are all rights reserved (see README.md).

## Hero models (all rights reserved, not CC0)

| File in this repo | What it is | Source | License |
| --- | --- | --- | --- |
| `assets/heroes/yaarbro.glb` | Yaarbro: a textured model on a skeleton, with clips for standing, walking, running, jumping, landing and rolling, swimming, and reaching for, catching, hanging from and letting go of a rope (the swimming and rope clips from Meshy's animation library, on Meshy's rig of his model: `tools/yaarbro.swim.json`, `tools/yaarbro.rope.json`). Put together and cleaned up from the owner's originals by `tools/prepare-rigged.py` and compressed by `tools/compress-hero.mjs`. | Made, rigged and animated by the owner in Meshy from the Caputo Mountain art | All rights reserved |
| `assets/heroes/caputo.glb` | Caputo: a textured model on a skeleton, with clips for standing, walking, running, jumping, falling and landing, swimming, catching and hanging from a rope in his jaws, and fishing with the rod in his jaws. The model is the owner's; the skeleton and clips are made by `tools/rig-quadruped.py`, and the file is compressed by `tools/compress-hero.mjs`. | Model made by the owner in Meshy from the Caputo Mountain art. Skeleton and clips made here. | All rights reserved |

## Enemy models (all rights reserved, not CC0)

| File in this repo | What it is | Source | License |
| --- | --- | --- | --- |
| `assets/enemies/marmot.glb` | The marmot scout: a textured model on a skeleton, with clips for watching, shuffling, the acorn warning, the throw, resting, being struck, hopping away and being beaten. The skeleton and clips are made by `tools/rig-quadruped.py`, and the file is compressed by `tools/compress-hero.mjs`. | Model made with Meshy's Image to 3D (Meshy 6) on the owner's account, from the owner's Caputo Mountain art of the marmot scout. Skeleton and clips made here. | All rights reserved |
| `assets/enemies/mosquito.glb` | The giant mosquito: a textured model on a skeleton, with clips for hovering, the dive warning, the dive, resting and being beaten. The skeleton, the see-through wings and the clips are made by `tools/rig-insect.py`, and the file is compressed by `tools/compress-hero.mjs`. | Model made with Meshy's Image to 3D (Meshy 7.1) on the owner's account, from the owner's Caputo Mountain art of the giant mosquito. Skeleton, wings and clips made here. | All rights reserved |

## Forest light

| File in this repo | What it is | Source | License |
| --- | --- | --- | --- |
| `assets/hdri/forest_slope_1k.hdr` | A photograph of a forest in every direction, used to light the scene. Never shown itself. | "Forest Slope" on Poly Haven: https://polyhaven.com/a/forest_slope | CC0 |

## Surface textures

Each texture is a colour picture (`_diff_`) and a picture of fine bumps (`_nor_gl_`), 1024 pixels square.

| Folder in `assets/textures/` | Used for | Source | License |
| --- | --- | --- | --- |
| `bark_brown_02` | Tree trunks, logs, stumps, the bough | https://polyhaven.com/a/bark_brown_02 | CC0 |
| `mossy_rock` | The rock under each bank, bare stone banks, boulders | https://polyhaven.com/a/mossy_rock | CC0 |
| `aerial_grass_rock` | The tops of the mossy banks | https://polyhaven.com/a/aerial_grass_rock | CC0 |
| `moss_wood` | Moss growing over bark and rock | https://polyhaven.com/a/moss_wood | CC0 |

## Sound and music

Recorded files, in `assets/audio/`. All are CC0, from OpenGameArt, downloaded on 2026-11-12 (those marked 2026-11-14 or 2026-11-15 on that day). Nothing came from the 2D game, which has no sound files, and no recording here is of a voice. Each short sound was made mono, cut to its sounding part and given a clean start and end; nothing else was changed unless the table says so.

| File in this repo | What it is | Source | License |
| --- | --- | --- | --- |
| `step-moss-1.wav` to `step-moss-4.wav` | Footsteps on moss. The pack's `SandL1`, `SandR1`, `SandL2` and `SandR2` (its grass and sand steps), softened above 2,600 hertz. | "Fantozzi's Footsteps (Grass/Sand & Stone)" by Fantozzi (submitted by qubodup): https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | CC0 |
| `step-wood-1.wav` to `step-wood-3.wav` | Footsteps on wood (the pack's `wood01` to `wood03`, with the deep bass under 160 hertz taken down so small speakers carry them). | "Different steps on wood, stone, leaves, gravel and mud" by TinyWorlds: https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | CC0 |
| `pounce.wav`, `marmot-throw.wav` | Caputo's pounce (`swish-9`) and the marmot scout's throw (`swish-13`). | "Swishes Sound Pack" by artisticdude: https://opengameart.org/content/swishes-sound-pack | CC0 |
| `strike.wav` | Landing on an enemy (`thwack-02`). | "Thwack Sounds" by AntumDeluge: https://opengameart.org/content/thwack-sounds | CC0 |
| `bounce.wav`, `step-mushroom.wav` | The mushroom bounce (the first 0.7 seconds of `boing.flac`) and a footstep on a mushroom cap (its first moment, played higher and shorter). | "Boing" by Aeva: https://opengameart.org/content/boing | CC0 |
| `hit.wav` | The hero is hit (`qubodupPunch05`). | "Punch" by qubodup: https://opengameart.org/content/punch | CC0 |
| `roll.wav` | Yaarbro's roll: two seconds of a ball rolling, joined end to start so it loops. | "Bowling Ball Rolling" by qubodup: https://opengameart.org/content/bowling-ball-rolling | CC0 |
| `checkpoint.wav`, `hearts-out.wav` | Reaching a checkpoint (`Chime_Confirm`) and running out of hearts (`Chime_Exit`). | "Chimey UI Sounds" by MouseBYTE: https://opengameart.org/content/chimey-ui-sounds | CC0 |
| `fall.wav` | Falling: the first second of the wind. | "Short wind sound" by remaxim: https://opengameart.org/content/short-wind-sound | CC0 |
| `marmot-warning.wav` | The marmot scout's warning: a squeaky toy (`squeak2`), played a fifth lower. | "Squeak Toy Sounds" by bart: https://opengameart.org/content/squeak-toy-sounds | CC0 |
| `button.wav` | Menu buttons (`select_002`). | "Interface Sounds" by Kenney (www.kenney.nl): https://opengameart.org/content/interface-sounds | CC0 |
| `leaf-tune.mp3` | The tune for finding the golden leaf (`Heavy_ConceptB.wav`), evened to a steady loudness and saved as MP3. | "Victory Fanfare Short" by cynicmusic (pixelsphere.org): https://opengameart.org/content/victory-fanfare-short | CC0 |
| `grove-music.mp3` | The grove's music: a calm track of 1 minute 22 seconds that loops (`Forest Whisper.wav`), evened to a steady loudness and saved as MP3. | "Forest Whisper Theme" by Cleyton Kauffman (https://soundcloud.com/cleytonkauffman): https://opengameart.org/content/forest-whisper-theme | CC0 |
| `boss-music.mp3` | The music of a boss fight: 40 seconds from the middle of the track (8 to 48 seconds in), joined end to start so it loops, set to the grove music's loudness and saved as MP3. | "Battle Theme" by Wolfgang_: https://opengameart.org/content/battle-theme-0 | CC0 |
| `boss-beaten.wav` | A boss is beaten (`PositiveChoice`), with a longer fade out. | "Short Jingle" by OO: https://opengameart.org/content/short-jingle | CC0 |
| `creak.wav` | A tipping log's creak: 1.1 seconds of `tree_creak.flac` from 0.3 seconds in, with the bass under 120 hertz taken out. Added 2026-11-14. | "Tree Creaking" by AntumDeluge: https://opengameart.org/content/tree-creaking | CC0 |
| `moss-rustle.wav` | Moss about to crumble: 0.8 seconds of `rustle07.flac`, with the bass under 150 hertz taken out. Added 2026-11-14. | "20 Rustles of dry leaves" by qubodup: https://opengameart.org/content/20-rustles-dry-leaves | CC0 |
| `moss-fall.wav` | Moss falling away (`bfh1_wood_falling_01.ogg`). Added 2026-11-14. | "75 CC0 breaking / falling / hit sfx" by rubberduck: https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 |
| `rope-grab.wav` | Taking hold of a rope swing: half a second of `tree_creak.flac` from 2.2 seconds in, played half as fast again so it is higher and shorter, with the bass under 150 hertz taken out. Added 2026-11-16. | "Tree Creaking" by AntumDeluge: https://opengameart.org/content/tree-creaking | CC0 |
| `rope-release.wav` | Letting go of a rope swing: `swish-8`, played at three quarters of its speed. The owner's pick (B) on the sound board, 2026-11-17. | "Swishes Sound Pack" by artisticdude: https://opengameart.org/content/swishes-sound-pack | CC0 |
| `huckleberry.wav`, `hidden-leaf.wav` | Picking up a huckleberry (Kenney's `drop_002`) and finding a hidden leaf (MouseBYTE's `Chime_Save`). Each mono at 32,000 samples a second, leading silence off, a 4 ms fade in and a fade out (0.04 s and 0.15 s). The owner's picks (B and A) on the sound board, 2026-11-17. | "Interface Sounds" by Kenney (www.kenney.nl): https://opengameart.org/content/interface-sounds ; "Chimey UI Sounds" by MouseBYTE: https://opengameart.org/content/chimey-ui-sounds | CC0 |
| `fish-cast.wav` | Casting a fishing line: `swish-7`, with its leading silence off and a short fade out. The owner's pick (A) on the sound board, 2026-11-19. | "Swishes Sound Pack" by artisticdude: https://opengameart.org/content/swishes-sound-pack | CC0 |
| `fish-reel.wav`, `fish-bite.wav`, `fish-splash.wav`, `fish-landed.wav` | Fishing: a reel winding (1.5 seconds of `reel.wav` from 1.0 second in, with the rumble under 120 hertz taken out, which loops), a bite (`bloop.wav`), a fish's splash (the first 0.9 seconds of `splash.wav`, with the rumble under 80 hertz taken out) and a landed fish (the first 1.3 seconds of `point_special.wav`). Each mono at 32,000 samples a second, leading silence off, a 4 ms fade in (10 ms for the reel) and a fade out. The owner's picks (A of each) on the sound board, 2026-11-19. | "Fisheefects" by You're Perfect Studio, sounds by Memoraphile: https://opengameart.org/content/fisheefects (offered under CC0 among other licenses) | CC0 |
| `pike-open.wav`, `pike-shrug.wav` | The monster pike is open to a hit (Kenney's `confirmation_002.ogg`, whole) and a hit bounces off it (the first 0.6 seconds of Kenney's `metalPot2.ogg`, faded out over the last 0.2). Each mono at 32,000 samples a second. Added 2026-12-02; the owner's OK on the preview page the same day. | "Interface Sounds" by Kenney: https://opengameart.org/content/interface-sounds and "50 RPG sound effects" by Kenney: https://opengameart.org/content/50-rpg-sound-effects | CC0 |
| `gust.wav` | The gust before a windy bough moves: 1.6 seconds of `wind3.wav` from 20 seconds in, faded in over 0.6 seconds and out over 0.7, with the bass under 150 hertz taken out. Added 2026-11-14. | "wind1" by Luke.RUSTLTD: https://opengameart.org/content/wind1 | CC0 |
| `water-in.wav` | A hero going into the water: 0.74 seconds of `splash_05.ogg`, with the rumble under 80 hertz taken out. Added 2026-11-14. | "40 CC0 water / splash / slime SFX" by rubberduck: https://opengameart.org/content/40-cc0-water-splash-slime-sfx | CC0 |
| `stroke.wav` | One swimming stroke at the surface: 0.32 seconds of `splash_03.ogg`, with the rumble under 80 hertz taken out. Added 2026-11-14. | "40 CC0 water / splash / slime SFX" by rubberduck: https://opengameart.org/content/40-cc0-water-splash-slime-sfx | CC0 |
| `surfacing.wav` | A swimmer's head coming back up: 0.52 seconds of `splash_02.ogg`, with the rumble under 80 hertz taken out. Added 2026-11-14. | "40 CC0 water / splash / slime SFX" by rubberduck: https://opengameart.org/content/40-cc0-water-splash-slime-sfx | CC0 |
| `lake-music.mp3` | Cocolalla Lake's music: the whole track of 2 minutes 12 seconds, which its composer made to loop (`morning_2d.2.ogg`), made mono, set to the grove music's loudness and saved as MP3 (about 43 kbps, to fit the sound budget). Added 2026-11-15. | "Morning Sky" by Centurion_of_war: https://opengameart.org/content/morning-sky | CC0 |
| `lake-lapping.wav` | Water lapping at the shore, played softly by the water: 5.6 seconds of `VistulaShort.mp3` from 91.8 seconds in, joined end to start with a 0.4-second crossfade so it loops, with the rumble under 100 hertz taken out, saved at 22,050 hertz (the recording has nothing above 11,000 hertz). Added 2026-11-15. | "Sea and river wave sounds" by RandomMind: https://opengameart.org/content/sea-and-river-wave-sounds | CC0 |
| `croc-warning.wav` | The crocodile's warning, its tell before a lunge: the first 0.74 seconds of a deep growl made by voice (`roar_04.ogg`), saved at 22,050 hertz. Added 2026-11-15. | "80 CC0 creture SFX #2" by rubberduck: https://opengameart.org/content/80-cc0-creture-sfx-2 | CC0 |
| `croc-bite.wav` | The crocodile's bite, as it lunges: the first 0.27 seconds of a crunchy bite made by voice (`crunchybite.ogg`). Added 2026-11-15. | "Crunchy bite" by fvcalderan: https://opengameart.org/content/crunchy-bite | CC0 |
| `croc-splash.wav` | The crocodile's splash, as it comes down after a lunge and when it is beaten: the first second of a cannonball landing in the sea (`cannon_miss.ogg`), faded out over 0.25 seconds. Added 2026-11-15. | "Ocean splash" by Thimras: https://opengameart.org/content/ocean-splash | CC0 |
| `croc-hit.wav` | The crocodile is struck: the first 0.42 seconds of a dull thump (`bfh1_hit_07.ogg`), saved at 22,050 hertz. Added 2026-11-15. | "75 CC0 breaking / falling / hit sfx" by rubberduck: https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 |
| `pike-hooked.wav` | The monster pike is hooked: a wooden thump (`bfh1_wood_hit_02.ogg`), with a plucked string (`pluck_002.ogg`) at half its speed 50 ms after it. The owner's pick (A) on the sound board, 2026-12-30. | "75 CC0 breaking / falling / hit sfx" by rubberduck: https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx ; "Interface Sounds" by Kenney (www.kenney.nl): https://opengameart.org/content/interface-sounds | CC0 |
| `line-snap.wav` | A fishing line snaps (`bfh1_wood_breaking_01.ogg`). The owner's pick (A), 2026-12-30. | "75 CC0 breaking / falling / hit sfx" by rubberduck: https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 |
| `pike-surface.wav` | The monster pike comes up beside the log: the first 1.1 seconds of `splash_07.ogg`, with the rumble under 80 hertz taken out. The owner's pick (B), 2026-12-30. | "40 CC0 water / splash / slime SFX" by rubberduck: https://opengameart.org/content/40-cc0-water-splash-slime-sfx | CC0 |
| `pike-snap.wav` | The monster pike's jaws: the crocodile's crunchy bite (`crunchybite.ogg`) at 0.72 of its speed, with a wet slap (`splash_10.ogg`) at half loudness. The owner's pick (A), 2026-12-30. | "Crunchy bite" by fvcalderan: https://opengameart.org/content/crunchy-bite ; "40 CC0 water / splash / slime SFX" by rubberduck: https://opengameart.org/content/40-cc0-water-splash-slime-sfx | CC0 |
| `kick.wav` | Walblum's kick: the first 0.3 seconds of `qubodupPunch01`. The owner's pick (A), 2026-12-30. | "Punch" by qubodup: https://opengameart.org/content/punch | CC0 |
| `claw-slash.wav` | Claw Slash: three swishes (`swish-10`, `swish-11` and `swish-12`) 70 ms apart, each a little higher. The owner's pick (A), 2026-12-30. | "Swishes Sound Pack" by artisticdude: https://opengameart.org/content/swishes-sound-pack | CC0 |
| `rescue.wav` | Reaching Walblum on the dock (`Chime_Load`). The owner's pick (B), 2026-12-30. | "Chimey UI Sounds" by MouseBYTE: https://opengameart.org/content/chimey-ui-sounds | CC0 |

The giant mosquito's three sounds and the low thump under a landing are made in code by this project (`src/audio/synth.ts`): there is no file, and nothing to credit. A jump and a landing have no files of their own: they play the moss and wood footsteps above.

SHA-256 of each download, as OpenGameArt served it:

| Download | SHA-256 |
| --- | --- |
| `Fantozzi-footsteps.7z` | `415d360e0911c1c1c5355ee94023b772e6f4044f59b9b580610e7dbffd1840fd` |
| `[kdd]DifferentSteps_0.zip` | `987d072b7deaa65177e005ddd8185f2351be7c9a76cd7575dea560549c39b33b` |
| `swishes.zip` | `7980215241b739a787dcf26f660ce510bb237900968789395a86911619795693` |
| `FisheefectsComplete.zip` ("Fisheefects") | `4532eca6b9829a56e91be2e3136d4c7ff2f987ee13e4a35bfdfb25fc3ce43d36` |
| `thwack-1.0.zip` | `8edb002735a01369ef4d6259573be4885f9fe32c9a9efa89dfbbb14067c8c8e5` |
| `boing.flac` | `9c6af38ca79332ad3fa66ad1229179d2a91655c1157d3620e21ef676f54d9fdd` |
| `qubodupPunch.7z` | `757795e8778acc377abacea902052c2dc707583c69d00b8baa2e76b670a02398` |
| `qubodup-bowling-roll.7z` | `3c99cfe42ecf8a87ab13f66f0f4c16d0a2bdbf75f825eb2e959baab581091af8` |
| `mousebyte_chimeyui.7z` | `6272bac49c8f3e9aa251a8c9e974a2e7f5756119657d0414197baeb129b0c549` |
| `short wind sound.wav` | `4435f5ad1baf171f21f876f778d0a8a7447becea0c4955bb2566e0c63ab20f41` |
| `RPGsounds_Kenney.zip` | `3ae398ad63e293f9c450bda22d5d81c3af69c74df66fc1400f33c012c0bbc231` |
| `squeak_toy.zip` | `3ba6419b05ebf8e0b7dd4395b3c10f26811c037e357143f10a159acdb2dabfb8` |
| `kenney_interfaceSounds.zip` | `f2193d072726d6758a5f7871b2dcc54dcce0d5c35c6f0a62f92549b327c81232` |
| `Heavy_ConceptB.wav` | `cf7aca1193530c804f41a22cfd9a2813c25d3c244fa96ad88c88c6206daa033d` |
| `forest_whisper_theme.zip` | `11516801f38f4b004fa9e3641ff287fa39cb998fc805d376b372cc03db4d573f` |
| `Battle.mp3` ("Battle Theme") | `dde7bd4f10bde031800ba8e22151fad591b7c13e1c9ae51920341b4e4ae37be5` |
| `PositiveChoice_0.ogg` ("Short Jingle") | `9a2288c29f9edfc1ab67869a00e84314f7343324f52a0c987baf2de9d7d38177` |
| `tree_creak.flac` ("Tree Creaking") | `9bab7c7f68850136c43fb91216c7c1760ac2bda22b2a31659905c559a464d422` |
| `qubodup-rustle.7z` ("20 Rustles of dry leaves") | `c5d7458085e9b208009388b832184bddc0045482f6fa67a1eb6ea09335bb7a43` |
| `sfx_breaking_and_falling.zip` ("75 CC0 breaking / falling / hit sfx") | `e6ee04d91c5f4d30cfda1260d2c9d1faf96fda36319287215fbd07bcb1a80451` |
| `wind3.wav` ("wind1") | `8def85e8546fb4850f017ede32b938593aeca5dfd3a9361cbabd80d455ff954d` |
| `water-splash-slime-sfx.zip` ("40 CC0 water / splash / slime SFX") | `7cd39abb49d4362a37ba18dc0e454c7dc1d08029d4e5b683149046bc237b2eba` |
| `morning_2d.2_0.ogg` ("Morning Sky") | `73fc1726c884255259a46f2e8ac0085bd1b730da99b5a228e1e1c03ae9c6cf22` |
| `VistulaShort_0.mp3` ("Sea and river wave sounds") | `8c24607e41edd6f018ec3582a07e5a8dbc57347276339cb68440951a0fb4cfb1` |
| `80-CC0-creature-sfx-2.zip` ("80 CC0 creture SFX #2") | `6d251aeaaaa9c2fffed8fc2f64bab3104725ceabf9259a8441994e7a20cfe22f` |
| `crunchybite.ogg` ("Crunchy bite") | `679e360c29fd61bbaa47bd5ff130652f9ff7d9b3a30fc010810671d19f0ebc71` |
| `cannon_miss.ogg` ("Ocean splash") | `d91a1effc2964673033fa9f8d22093029fa0b500aea0bafb86724738c0e89fe3` |

## Stand-in model

| File in this repo | What it is | Source | License |
| --- | --- | --- | --- |
| `assets/models/standin.glb` | A rigged, animated robot used to build and check the model loader and animation player. Only downloaded when the address has `?standin`. Not a character in the game. | "RobotExpressive" by Tomás Laulhé (Quaternius), with changes by Don McCurdy, from the three.js examples: https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive | CC0 1.0 |

## How the files were fetched

The Poly Haven files were downloaded straight from Poly Haven on 2026-11-10: the list of files for each one from `https://api.polyhaven.com/files/<name>`, and the files themselves from `https://dl.polyhaven.org`. Each download was checked against the checksum Poly Haven publishes for it. To fetch one again, open its Poly Haven page above and download the 1K JPG maps (or the 1K HDR), or use the addresses below.

- Textures: the 1K JPG colour and bump pictures, exactly as Poly Haven serves them, from `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<name>/<file>`. SHA-256 of each:

| File | SHA-256 |
| --- | --- |
| `aerial_grass_rock_diff_1k.jpg` | `57b8041bfe0d0f01430e4dbaad45e7ddddf0a9fc97317f90dbc51f7b0d9e1b5d` |
| `aerial_grass_rock_nor_gl_1k.jpg` | `1aa3e23bff453f152e089b9f83aa36b4901651e019f7e2ca01d5331a9bbbda78` |
| `bark_brown_02_diff_1k.jpg` | `920fa0bed0c9d78c1d530e99795113afd532d7db746de440f4a85d7c83ed0f1a` |
| `bark_brown_02_nor_gl_1k.jpg` | `0d5e691e8ad8bcd093a3587887fda2a6b4a948b5708a4f256f7919584c6eb857` |
| `moss_wood_diff_1k.jpg` | `758a9720d29ca030d505fac0f8fdd90db172882ff149d8ea730c11d57c98924c` |
| `moss_wood_nor_gl_1k.jpg` | `008a7f7c7b76f9200bf623418b8d350cd81c42e107e9afed01d1102f176d8797` |
| `mossy_rock_diff_1k.jpg` | `4dbf37f1b0465c9c8914213163923be159716f5b97fb6946437b6c5e143ef540` |
| `mossy_rock_nor_gl_1k.jpg` | `232cdd6a9fdfd01bb8bb1f8f604c53dbca79fa0d3d7995edf85c9945757aa8df` |

- Forest light: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/forest_slope_1k.hdr`. SHA-256 `926a6bb81897919b2924f42407162b8d54be91eab2da3fe7fe19daf308cfa09a`. The copy here was first taken from a public copy on GitHub (`pmndrs/drei-assets` at commit `456060a26bbeb8fdf79326f224b6d99b8bcce736`), before Poly Haven could be reached. It was then compared with Poly Haven's own download and is the same file, byte for byte, so it was not replaced.
- Stand-in model: `examples/models/gltf/RobotExpressive/RobotExpressive.glb` from `mrdoob/three.js`, `dev` branch, fetched 2026-11-10. SHA-256 `047f5e5fb3bb6d378bd1df16ca6137f2a596c99b3a1b5690b4020c05aaf6f319`.

## Made here

Drawn in code when the game starts, so there is no file to credit: the cut rings on stumps and log ends, mushroom caps and gills, fir boughs, fern fronds, the golden leaf, the sky, the mist, shafts of light and the leaf shade. See `src/view/pictures.ts`. The shapes of everything in the grove are built in code too (`src/view/scenery.ts`, `src/view/forest.ts`).

Made for this game by the scripts in `tools/textures/`, which build small scenes in Blender and draw them flat: the textures `grove_bark`, `grove_moss`, `grove_roots`, `grove_rock`, `grove_floor`, `grove_foliage`, `lake_wood` and `lake_bed` in `assets/textures/`. Nothing in them comes from anybody else's picture, model or scan.

## Code libraries shipped with the game

Not assets, but part of what a player downloads: [three.js](https://threejs.org) (MIT), which includes the Basis Universal texture decoder (Apache 2.0) and the meshopt decoder (MIT).
