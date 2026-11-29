# Final submission checklist

## Form values

- Project: `Sonrat - Voice Support for Bharat`
- Build type: Extension of Round 1 idea (Sonrat)
- Theme: Livelihoods and small business
- State: Select the state where the team is based
- GitHub: `https://github.com/adityaRaj369/sonrat-voice-bharat`
- YouTube: paste the public or unlisted demo URL
- Pitch deck: `Sonrat-Voice-Bharat-Pitch-Deck.pdf`
- Live link: leave empty unless it has been tested from an incognito window

## Before the one-time submit

1. Clone the public repository on a clean machine.
2. Run `docker compose up --build`.
3. Open `http://localhost:3000`.
4. Select English, Hindi or Hinglish.
5. Speak or type an order-support example.
6. Verify the reply and structured ticket appear.
7. Record a demo no longer than three minutes.
8. Upload the video as public or unlisted and test its URL in an incognito window.
9. Open the PDF and confirm it is readable and below 10 MB.
10. Keep the repository, video and deck unchanged until the judging date.

The root Docker app is the judge entrypoint. `production/backend` and `production/client` contain the complete sanitized Sonrat source for architecture review; they are not required to run the no-secret demo.
