# Kahoot Pi Version 1

A simple Kahoot-like classroom quiz app using Node.js, Express, and Socket.IO.

## Features

- Teacher creates a room
- Teacher chooses a question set before creating a room
- Students join with name after the teacher creates a game
- Duplicate names in the active game are prevented
- Teacher starts questions
- Students answer multiple-choice questions
- Teacher reveals the correct answer
- Scoreboard updates in real time

## Install

```bash
npm install
```

## Run

```bash
npm start
```

Then open:

```text
http://localhost:3000
```

## Raspberry Pi classroom use

Start the server on your Raspberry Pi:

```bash
npm start
```

Find the Raspberry Pi IP address:

```bash
hostname -I
```

Example:

```text
192.168.1.45
```

Teacher page:

```text
http://192.168.1.45:3000/teacher.html
```

Student page:

```text
http://192.168.1.45:3000/player.html
```

All devices must be connected to the same network.

## Add or edit question sets

Question sets are loaded from JSON files in this folder:

```text
quizzes
```

Each `.json` file appears in the teacher's Question Set list. To add a new set, copy `quizzes/sample-quiz.json`, rename it, and edit its `title` and `questions`.

Restart the server after adding, removing, or editing quiz files.

See this file for examples of every supported question type:

```text
quizzes/mixed-question-types-demo.json
```

Supported question `type` values:

- `multiple-choice`: use `choices` and zero-based `correctAnswer`
- `true-false`: use boolean `correctAnswer`
- `fill-in-the-blank`: use `answers` for accepted text answers
- `short-answer`: use `answers` if it should be auto-scored
- `essay`: collected but not automatically scored
- `computational`: use numeric `answer` and optional `tolerance`
- `matching`: use `pairs` with `prompt` and `match`
- `drag-and-drop`: use `items`, `targets`, and `correctPlacements`
- `hotspot`: use `hotspots`; mark one with `"correct": true`
