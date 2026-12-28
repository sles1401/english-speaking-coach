# SpeakFlow — English Speaking Coach

A real-time English speaking practice web app built with **TypeScript**, **React**, **Express**, and the **Gemini Live Interactions API (`gemini-live-1` over WebRTC)**.

## Features

- **Real-time voice conversation:** Speak naturally in your browser and get instant spoken replies over WebRTC.
- **Practice modes:** Free Chat, Discord Speaking Partner, Job Interview, and Targeted Pronunciation & Grammar Drill.
- **Non-interrupting feedback:** The AI logs grammar, phrasing, pronunciation, and vocabulary tips to the side panel without interrupting your speaking flow.
- **Progress tracking:** Saves your focus areas and session history locally in `data/progress.json`.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure your Gemini API key**
   Copy `.env.example` to `.env` and paste your key from [Google AI Studio](https://aistudio.google.com/apikey):
   ```bash
   cp .env.example .env
   ```

3. **Run the app**
   ```bash
   npm run dev
   ```
   Then open `http://localhost:5173` in your browser.
