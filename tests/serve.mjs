import express from "express";
import { resolve } from "node:path";

const app = express();
app.get("/frame", (_, response) => response.send('<iframe src="/"></iframe>'));
app.get("/fixture", (_, response) => response.send("<title>Test fixture</title>"));
app.get("/desktop/", (_, response) => response.sendFile(resolve("dist-desktop/index.html")));
app.get("/local/", (_, response) => response.sendFile(resolve("dist/index.html")));
app.post(["/api/e", "/api/track"], (_, response) => response.status(204).end());
app.use(express.static("dist-browser"));
app.use("/assets", express.static("dist-desktop/assets"), express.static("dist/assets"));
app.listen(48123, "127.0.0.1");
