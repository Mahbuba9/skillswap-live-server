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
    const joinsCollection = db.collection("joins");

    // One join per user per event, enforced by the database
    await joinsCollection.createIndex({ eventId: 1, userEmail: 1 }, { unique: true });

    await db.command({ ping: 1 });
    console.log("Connected to MongoDB");

    // Finds an event and checks that the logged-in user created it
    async function findOwnEvent(req, res) {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        res.status(400).send({ message: "Invalid event ID" });
        return null;
      }
      const event = await eventsCollection.findOne({ _id: new ObjectId(id) });
      if (!event) {
        res.status(404).send({ message: "Event not found" });
        return null;
      }
      if (event.creatorEmail !== req.user.email) {
        res.status(403).send({ message: "You can only change events you created" });
        return null;
      }
      return event;
    }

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

    // Get all events created by the logged-in user (for Manage Events)
    app.get("/my-events", verifyToken, async (req, res) => {
      const events = await eventsCollection
        .find({ creatorEmail: req.user.email })
        .sort({ eventDate: 1 })
        .toArray();
      res.send(events);
    });

    // Get all events the logged-in user joined, sorted by event date
    app.get("/my-joins", verifyToken, async (req, res) => {
      const joins = await joinsCollection.find({ userEmail: req.user.email }).toArray();
      const eventIds = joins.map((join) => join.eventId);
      const events = await eventsCollection
        .find({ _id: { $in: eventIds } })
        .sort({ eventDate: 1 })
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

    // Has the logged-in user joined this event?
    app.get("/events/:id/join-status", verifyToken, async (req, res) => {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid event ID" });
      }
      const join = await joinsCollection.findOne({
        eventId: new ObjectId(id),
        userEmail: req.user.email,
      });
      res.send({ joined: Boolean(join) });
    });

    // Join an event (logged-in users only)
    app.post("/events/:id/join", verifyToken, async (req, res) => {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: "Invalid event ID" });
      }
      const eventId = new ObjectId(id);
      const event = await eventsCollection.findOne({ _id: eventId });

      if (!event) {
        return res.status(404).send({ message: "Event not found" });
      }
      if (new Date(event.eventDate) < new Date()) {
        return res.status(400).send({ message: "This event has already taken place" });
      }
      if (event.creatorEmail === req.user.email) {
        return res.status(400).send({ message: "You are hosting this event" });
      }

      // 1) Save the join (the unique index blocks duplicates)
      try {
        await joinsCollection.insertOne({
          eventId,
          eventTitle: event.title,
          userEmail: req.user.email,
          userName: req.user.name,
          joinedAt: new Date(),
        });
      } catch (error) {
        if (error.code === 11000) {
          return res.status(409).send({ message: "You have already joined this event" });
        }
        throw error;
      }

      // 2) Take a seat, only if one is still free
      const seatFilter =
        event.seatLimit > 0
          ? { _id: eventId, $expr: { $lt: ["$joinedCount", "$seatLimit"] } }
          : { _id: eventId };
      const update = await eventsCollection.updateOne(seatFilter, { $inc: { joinedCount: 1 } });

      if (update.modifiedCount === 0) {
        // No seat left: undo the join
        await joinsCollection.deleteOne({ eventId, userEmail: req.user.email });
        return res.status(409).send({ message: "Sorry, this event is already full" });
      }

      res.send({ message: "You have joined the event", joined: true });
    });

    // Update an event (creator only)
    app.patch("/events/:id", verifyToken, async (req, res) => {
      const event = await findOwnEvent(req, res);
      if (!event) return;

      const { title, description, eventType, thumbnail, location, eventDate, seatLimit } =
        req.body;
      const date = new Date(eventDate);

      if (!title || !eventType || !location || !eventDate || isNaN(date.getTime())) {
        return res.status(400).send({ message: "Please fill in all required fields" });
      }
      if (date <= new Date()) {
        return res.status(400).send({ message: "Event date must be in the future" });
      }
      const seats = Number(seatLimit) || 0;
      if (seats > 0 && seats < (event.joinedCount || 0)) {
        return res.status(400).send({
          message: `${event.joinedCount} volunteers already joined, so seats cannot be fewer than that`,
        });
      }

      const result = await eventsCollection.updateOne(
        { _id: event._id },
        {
          $set: {
            title,
            description,
            eventType,
            thumbnail,
            location,
            eventDate: date,
            seatLimit: seats,
            updatedAt: new Date(),
          },
        }
      );
      res.send(result);
    });

    // Delete an event (creator only) and its join records
    app.delete("/events/:id", verifyToken, async (req, res) => {
      const event = await findOwnEvent(req, res);
      if (!event) return;

      await joinsCollection.deleteMany({ eventId: event._id });
      const result = await eventsCollection.deleteOne({ _id: event._id });
      res.send(result);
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