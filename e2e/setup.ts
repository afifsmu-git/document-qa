import { MongoClient } from "mongodb";

export default function setup() {
  const name = process.env.E2E_DB_NAME;
  const uri = process.env.E2E_MONGODB_URI;
  if (!name || !/^project_qa_e2e_[0-9a-f]{32}$/.test(name) || !uri) {
    throw new Error("An isolated test database was not configured.");
  }

  return async () => {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try {
      await client.db(name).dropDatabase();
    } finally {
      await client.close();
    }
  };
}
