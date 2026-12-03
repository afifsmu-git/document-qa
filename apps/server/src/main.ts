import "reflect-metadata";
import { Controller, Get, Module, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ChatModule } from "./chat/chat.module";
import { Database } from "./database";
import { DocumentStorageModule } from "./documents/document.store";
import { DocumentsController } from "./documents/documents.controller";
import { DocumentsService } from "./documents/documents.service";

@Controller("health")
class HealthController {
  constructor(private readonly database: Database) {}

  @Get()
  async check() {
    try {
      await this.database.ping();
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException("MongoDB is unavailable.");
    }
  }
}

@Module({
  controllers: [DocumentsController, HealthController],
  imports: [DocumentStorageModule, ChatModule],
  providers: [DocumentsService],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { abortOnError: false });
  app.setGlobalPrefix("api");
  app.enableShutdownHooks();
  try {
    await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? "127.0.0.1");
  } catch (error) {
    await app.close();
    throw error;
  }
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not start the API.");
  process.exitCode = 1;
});
