# Frontend

Angular SPA for the comments test task.

## What is implemented

- root comments list with paging and sorting
- nested replies
- reply to reply
- captcha flow in modal before submit
- HTML toolbar for allowed tags
- attachment upload and preview
- long comment collapse / expand
- lightbox preview for images and text attachments
- credentials save to browser storage

## Tech stack

- Angular 21
- TypeScript
- nginx for container runtime

## Local development

Install dependencies:

```bash
npm install
```

Run dev server:

```bash
npm start
```

Frontend runs on:

```txt
http://localhost:4200
```

## Build

```bash
npm run build
```

Production output:

```txt
dist/comments-app/browser
```

## Backend API

The app uses:

- local backend in dev: `http://localhost:5165`
- Azure backend in deployed mode: `https://spacommentsapp-afaba0e3cmhhe3c2.swedencentral-01.azurewebsites.net`

## Docker

Build image:

```bash
docker build -t comments-frontend .
```

Run container:

```bash
docker run --rm -p 8080:80 comments-frontend
```

Frontend will be available at:

```txt
http://localhost:8080
```
