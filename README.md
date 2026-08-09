# Wordle Clone

A browser-based clone of Wordle, built with plain HTML, CSS, and JavaScript (no frameworks or build step).

## Features

- Daily word puzzle — a new answer is selected automatically each day based on the date
- 6 guesses to find the 5-letter word, with color-coded feedback (correct / present / absent)
- On-screen and physical keyboard support, with keys colored to reflect guessed letters
- Win/loss detection with flip and shake animations
- Statistics tracking (played, win %, current streak, max streak, guess distribution), persisted in `localStorage`
- Share button that copies an emoji grid of your results to the clipboard
- Countdown to the next day's word
- "How to play" help modal

## Running locally

The game fetches `5-letter-words.txt` via `fetch()`, so it must be served over HTTP rather than opened directly as a `file://` URL.

```bash
python3 -m http.server 8765
```

Then open [http://localhost:8765](http://localhost:8765) in your browser.

To stop the server, find and kill the process:

```bash
lsof -nP -iTCP:8765 -sTCP:LISTEN
kill <PID>
```

## Project structure

```
index.html          Page markup (board, keyboard, modals)
style.css            Styling and animations
script.js            Game logic, state, and rendering
5-letter-words.txt   Word list used for daily answers and valid guesses
```
