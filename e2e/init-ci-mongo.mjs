import { MongoClient } from "mongodb";
import { setTimeout as delay } from "node:timers/promises";

// CircleCI owns this disposable replica set. Local development initializes its own.
const host = "127.0.0.1:27017";
const direct = `mongodb://${host}/?directConnection=true`;
let lastError;

for (let attempt = 0; attempt < 40; attempt++) {
  const client = new MongoClient(direct, { serverSelectionTimeoutMS: 1000 });
  try {
    const admin = client.db("admin");
    const hello = await admin.command({ hello: 1 });
    if (hello.isWritablePrimary && hello.setName === "rs0") {
      console.log("The CI MongoDB replica set is ready.");
      process.exitCode = 0;
      break;
    }
    if (hello.isreplicaset && !hello.setName) {
      await admin.command({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host }] } });
    }
    lastError = new Error("MongoDB is waiting for election.");
  } catch (error) {
    lastError = error;
  } finally {
    await client.close();
  }
  process.exitCode = 1;
  await delay(500);
}

if (process.exitCode !== 0) console.error(lastError);
