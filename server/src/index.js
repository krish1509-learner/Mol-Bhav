import app from "./app.js";

const PORT = Number(process.env.PORT) || 8787;

app.listen(PORT, () => {
  console.log(`Mol-Bhav server running at http://localhost:${PORT}`);
  console.log(
    process.env.SARVAM_API_KEY?.trim()
      ? "Sarvam API key: loaded"
      : "Sarvam API key: MISSING — add SARVAM_API_KEY to server/.env and restart",
  );
});
