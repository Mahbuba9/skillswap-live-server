import "dotenv/config";
import { MongoClient } from "mongodb";

// Use the email and name of the account you registered on the client
const CREATOR = {
  email: "mahbubaahmed434@gmail.com",
  name: "Mahbuba Ahmed",
};

// Returns a date N days from today at the given hour
function daysFromNow(days, hour = 9) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

const events = [
  {
    title: "Winter Clothes Distribution",
    description:
      "Help us hand out warm clothes to families who sleep outdoors during the cold nights. Bring gloves and a friendly smile.",
    eventType: "Donation",
    thumbnail: " https://www.pexels.com/photo/a-group-of-volunteers-sorting-clothes-into-containers-posing-together-6995106/",
    location: "Mirpur 10, Dhaka",
    eventDate: daysFromNow(3),
    seatLimit: 30,
  },
  {
    title: "Blanket Distribution for the Needy",
    description:
      "We are packing and distributing 300 blankets to elderly people and rickshaw pullers before the coldest week of winter.",
    eventType: "Donation",
    thumbnail: " https://unsplash.com/photos/close-up-of-woman-checking-list-of-donated-clothes-for-charity-while-packing-boxes-at-home-U358ZZNyMTQ",
    location: "Mohammadpur, Dhaka",
    eventDate: daysFromNow(5, 16),
    seatLimit: 25,
  },
  {
    title: "Dhanmondi Lake Cleanup Drive",
    description:
      "Join neighbours to clear plastic and litter from the lake banks. Gloves, bags, and water will be provided.",
    eventType: "Cleanup",
    thumbnail: " https://unsplash.com/photos/diverse-group-of-volunteers-holding-trash-bags-outdoors-NGdaKKVt4w0",
    location: "Dhanmondi Lake, Dhaka",
    eventDate: daysFromNow(7, 8),
    seatLimit: 40,
  },
  {
    title: "Tree Plantation at Sector 7 Park",
    description:
      "Plant 150 native saplings with us and help bring more shade and cleaner air to Uttara.",
    eventType: "Plantation",
    thumbnail: " https://unsplash.com/photos/a-couple-of-people-kneeling-down-to-plant-a-tree-qi4FA98Fg8w",
    location: "Uttara Sector 7, Dhaka",
    eventDate: daysFromNow(10),
    seatLimit: 35,
  },
  {
    title: "Free Health Checkup Camp",
    description:
      "Volunteer doctors and helpers will offer free blood pressure, sugar, and eye checkups for local residents.",
    eventType: "Health Camp",
    thumbnail: "  https://unsplash.com/photos/a-group-of-people-in-a-room-jKE8n32_EVs",
    location: "Kamrangirchar, Dhaka",
    eventDate: daysFromNow(14, 10),
    seatLimit: 20,
  },
  {
    title: "Weekend Reading Circle for Children",
    description:
      "Read stories, share books, and help children from nearby slums build a love for reading.",
    eventType: "Education",
    thumbnail: " https://unsplash.com/photos/they-love-being-creative-large-group-of-children-and-teacher-have-class-at-nature-Y2qiqM4sOpg",
    location: "Kawran Bazar, Dhaka",
    eventDate: daysFromNow(18, 15),
    seatLimit: 15,
  },
  {
    title: "Road Safety Awareness Walk",
    description:
      "Walk with us to raise awareness about safe road crossing and helmet use among students and commuters.",
    eventType: "Awareness",
    thumbnail: " https://unsplash.com/photos/group-of-people-walking-with-a-flag-yWz9iJQhhNk",
    location: "Farmgate, Dhaka",
    eventDate: daysFromNow(21, 9),
    seatLimit: 50,
  },
];

const client = new MongoClient(process.env.MONGODB_URI);

try {
  await client.connect();
  const eventsCollection = client.db("skillswapLive").collection("events");

  const docs = events.map((event) => ({
    ...event,
    joinedCount: 0,
    creatorEmail: CREATOR.email,
    creatorName: CREATOR.name,
    createdAt: new Date(),
  }));

  const result = await eventsCollection.insertMany(docs);
  console.log(`Added ${result.insertedCount} sample events`);
} catch (error) {
  console.error("Seeding failed:", error.message);
} finally {
  await client.close();
}