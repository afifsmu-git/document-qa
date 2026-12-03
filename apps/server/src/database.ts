import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { MongoClient, type ClientSession } from "mongodb";

@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy {
  private readonly client = new MongoClient(
    process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/?replicaSet=rs0",
    { serverSelectionTimeoutMS: 5000 },
  );
  readonly db = this.client.db(process.env.MONGODB_DATABASE ?? "project_qa");

  async onModuleInit() {
    try {
      await this.client.connect();
      const topology = await this.db.admin().command({ hello: 1 });
      if (!topology.setName && topology.msg !== "isdbgrid") {
        throw new Error("MongoDB needs a replica set for ingestion and deletion transactions.");
      }
    } catch (error) {
      await this.client.close();
      throw new Error("Cannot initialize MongoDB. Check the replica set and server environment.", { cause: error });
    }
  }

  async ping() {
    await this.db.command({ ping: 1 });
  }

  async transaction(operation: (session: ClientSession) => Promise<void>) {
    await this.client.withSession((session) => session.withTransaction(() => operation(session)));
  }

  async onModuleDestroy() {
    await this.client.close();
  }
}
