const express = require("express");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const path = require("path");
const fs = require("fs");
const { processVideo } = require("./services/videoProcessor");

const app = express();
const PORT = process.env.PORT || 3002;

// Middleware
app.use(cors());
app.use(express.json());

// Temp directory for processing
const TEMP_DIR = path.join(__dirname, "temp");
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Main preprocessing endpoint
app.post("/api/preprocess", async (req, res) => {
  const { videoUrl } = req.body;

  if (!videoUrl) {
    return res.status(400).json({ error: "videoUrl is required" });
  }

  const jobId = uuidv4();
  const jobDir = path.join(TEMP_DIR, jobId);

  try {
    console.log(`[${jobId}] Starting preprocessing for: ${videoUrl}`);

    // Create job directory
    fs.mkdirSync(jobDir, { recursive: true });

    // Process video
    const result = await processVideo(videoUrl, jobDir, jobId);

    console.log(`[${jobId}] Preprocessing completed successfully`);

    res.json({
      success: true,
      jobId,
      ...result,
    });
  } catch (error) {
    console.error(`[${jobId}] Preprocessing failed:`, error);
    res.status(500).json({
      success: false,
      error: error.message || "Preprocessing failed",
    });
  } finally {
    // Cleanup job directory
    try {
      if (fs.existsSync(jobDir)) {
        fs.rmSync(jobDir, { recursive: true, force: true });
        console.log(`[${jobId}] Cleaned up job directory`);
      }
    } catch (cleanupError) {
      console.error(`[${jobId}] Cleanup failed:`, cleanupError);
    }
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Preprocess server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
