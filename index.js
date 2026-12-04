import express from "express";
import cors from "cors";
import "dotenv/config";
import { MongoClient, ServerApiVersion, ObjectId } from "mongodb";

const app = express();
const port = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();
    const db = client.db("skillswapLive");
    const eventsCollection = db.collection("events");
    await db.command({ ping: 1 });
    console.log("Connected to MongoDB");

    // Create a new event
    app.post("/events", async (req, res) => {
      const event = req.body;
      const eventDate = new Date(event.eventDate);

      if (!event.title || !event.eventDate || isNaN(eventDate.getTime())) {
        return res.status(400).send({ message: "Title and a valid date are required" });
      }
      if (eventDate < new Date()) {
        return res.status(400).send({ message: "Event date must be in the future" });
      }

      const newEvent = {
        ...event,
        eventDate,
        seatLimit: Number(event.seatLimit) || 0,
        joinedCount: 0,
        createdAt: new Date(),
      };
      const result = await eventsCollection.insertOne(newEvent);
      res.send(result);
    });

    // Get upcoming events only (soonest first), optional ?limit=6
    app.get("/events", async (req, res) => {
      const limit = Number(req.query.limit) || 0;
      const events = await eventsCollection
        .find({ eventDate: { $gte: new Date() } })
        .sort({ eventDate: 1 })
        .limit(limit)
        .toArray();
      res.send(events);
    });

    // Get a single event by its ID
    app.get("/events/:id", async (req, res) => {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid event ID" });
      }
      const event = await eventsCollection.findOne({ _id: new ObjectId(id) });
      if (!event) {
        return res.status(404).send({ message: "Event not found" });
      }
      res.send(event);
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
  }
}
run();

app.get("/", (req, res) => {
  res.send("SkillSwap Live server is running");
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});