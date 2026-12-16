import express from "express";
import cors from "cors";
import "dotenv/config";
import { MongoClient, ServerApiVersion, ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
const port = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL;

app.use(cors({ origin: CLIENT_URL, credentials: true }));
app.use(express.json());

// Public keys published by BetterAuth on the client
const JWKS = createRemoteJWKSet(new URL(`${CLIENT_URL}/api/auth/jwks`));

// Checks the "Authorization: Bearer <token>" header
async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).send({ message: "Please log in to continue" });
  }

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: CLIENT_URL,
      audience: CLIENT_URL,
    });
    req.user = {
      id: payload.sub || payload.id,
      email: payload.email,
      name: payload.name,
    };
    next();
  } catch (error) {
    return res.status(401).send({ message: "Your session has expired. Please log in again." });
  }
}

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

    // Test route: shows who the token belongs to
    app.get("/auth/me", verifyToken, (req, res) => {
      res.send(req.user);
    });

    // Create a new event (logged-in users only)
    app.post("/events", verifyToken, async (req, res) => {
      const { title, description, eventType, thumbnail, location, eventDate, seatLimit } =
        req.body;
      const date = new Date(eventDate);

      if (!title || !eventType || !location || !eventDate || isNaN(date.getTime())) {
        return res.status(400).send({ message: "Please fill in all required fields" });
      }
      if (date <= new Date()) {
        return res.status(400).send({ message: "Event date must be in the future" });
      }

      const newEvent = {
        title,
        description,
        eventType,
        thumbnail,
        location,
        eventDate: date,
        seatLimit: Number(seatLimit) || 0,
        joinedCount: 0,
        creatorEmail: req.user.email, // taken from the token, not the form
        creatorName: req.user.name,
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