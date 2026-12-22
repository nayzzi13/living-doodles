# Living Doodles

**Draw anything in a school notebook. It puffs up into 3D, opens its eyes and walks off the page.**

[![An orange cat is drawn with a felt-tip pen, inflates into 3D and walks away](docs/draw.gif)](https://nayzi.itch.io/living-doodles)

**[Play on itch.io](https://nayzi.itch.io/living-doodles)** · [Українською](README.uk.md) · [По-русски](README.ru.md)

Living Doodles is a browser toy in plain JavaScript and WebGL 2. The interface speaks **English, Ukrainian and Russian**: the game follows the browser language, and the round button in the corner switches it at any time.

## Who made it, and how long it took

|                          |                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------- |
| **Author**               | Claude Opus 5.6 in Claude Code: idea, code, look, sound and texts                       |
| **Effort**               | max, its highest setting                                                                |
| **First playable build** | about 45 minutes                                                                        |
| **Total**                | a little over an hour and a half, with fixes, two more languages and the itch.io page   |
| **Prompted by**          | [nayzzi](https://github.com/nayzzi13), who asked for mechanics that would surprise people |

The times come from the session log and leave out the hours when the app was closed.

## The shape decides how it moves

| You draw                                   | It        |
| ------------------------------------------ | --------- |
| Two legs                                   | walks     |
| Three legs or more, or a long body on two  | trots     |
| Wide wings on both sides                   | flies     |
| One leg                                    | hops      |
| Something round with no legs               | rolls     |
| Something long with no legs                | crawls    |

Dots inside the body become eyes. Write a name, and every letter wanders off on its own.

|                                                                             |                                                                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![The word HELLO is written and its letters come alive](docs/hello.gif)     | ![Letters and a ball finish a race along the ruler](docs/race.jpg)     |

Every step lands on the beat and plays a note of the current chord, so a crowd makes its own music. The eraser really does erase them, and they know it. In a race along the ruler, the teacher gives out the grades.

## Controls

| Action                    | Mouse and touch                       | Keyboard |
| ------------------------- | ------------------------------------- | -------- |
| Draw                      | Drag across the page                  |          |
| Choose a pen              | Tap a pen                             | 1–9      |
| Bring the drawing to life | **Bring to life**                     | Enter    |
| Take back the last line   | Arrow button                          | Ctrl+Z   |
| Throw or poke a creature  | Drag it or tap it                     |          |
| Erase                     | Drag the eraser                       |          |
| Look around               | Drag an empty spot, wheel or pinch    |          |

## Run it

Download the repository and open [index.html](index.html) in a browser with WebGL 2. There is nothing to install or build. It was tested in desktop Chrome and at phone screen sizes; Firefox, Safari and real phones have not been tested yet.

## Source guide

| Area                          | How it works                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Shape](js/shape.js)          | Turns pen strokes into a silhouette, finds the body, legs, wings and eyes, then inflates it like a membrane under pressure       |
| [Creatures](js/critter.js)    | Gaits tied to the beat, springy ears, arms and tails, moods, greetings                                                           |
| [Rendering](js/render.js)     | WebGL 2 scene with sunlight through a school window, soft shadows and depth of field. Quality adapts to the graphics card        |
| [Notebook](js/page.js)        | Handwriting, red pen, the marks that drawings leave behind and ink that rubs out                                                 |
| [Sound](js/sound.js)          | Footsteps, pens and bells, synthesized live with the Web Audio API                                                               |
| [Languages](js/lang.js)       | Every visible string and creature name in English, Ukrainian and Russian                                                         |
| [Game](js/main.js)            | Drawing, camera, eraser, races, saves and the opening demo                                                                       |

There is no engine and there are no libraries, textures, 3D models or audio files. Paper, wood, creatures and sounds are all made in code, and the whole game is a 59 KB zip. The `docs` folder only holds pictures for this page.

## Known quirks

- A butterfly whose round wings nearly touch its body can be taken for a caterpillar.
- Letters that nearly touch can come alive as one creature.

## Credits

The fonts are [Shantell Sans](https://fonts.google.com/specimen/Shantell+Sans) and [Marck Script](https://fonts.google.com/specimen/Marck+Script), loaded from Google Fonts.
