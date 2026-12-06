# Music

Music sends the song you are playing on Spotify with each reply, so the model can work it into the scene.

## What it does

**Music** checks what you are playing before each reply and tells the model the song, the artist and the line playing now. A character who could hear it reacts in their own voice and taste.

**Lyrics** adds the song's lyrics from LRCLIB, up to about 700 tokens per reply. With it off, the model gets the song's name and artist only.

**How the model engages with the song** is the instruction sent after the song and its lyrics with each reply. You can edit the wording here or in [Setup, Prompts](page:prompts).

The first time you turn Music on, tap Log in and follow the steps to connect your Spotify account. The page then shows what you are playing and lets you check the song now.

## Model calls and cost

- Music makes no model call of its own. The song and its lyrics ride the reply request that is already being sent.
- Spotify and LRCLIB are read in code before the reply, and a song you have already played is kept in memory for the session.
- The lyrics cap keeps the extra text near 700 tokens, so a long song does not crowd out the story.
- A paid connection counts this reply toward the monthly ceiling in [Spend](page:spend), as it does for any reply.

## Why it works this way

- The song is part of the scene. The instruction asks the model to use the sound, the mood and the lyrics, so the reply answers what is actually playing.
- Lyrics are optional because some songs are instrumental or hard to find, and the song's name and artist still give the model something to work with.
- The check runs in code, so nothing is sent to a model just to learn what is playing.
- The Music card under the reply keeps the song with that reply, the same way the other story cards keep their facts.
