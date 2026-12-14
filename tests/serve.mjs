import express from "express";

const app = express();
app.get("/frame", (_, response) => response.send('<iframe src="/"></iframe>'));
app.use(express.static("dist-browser"));
app.listen(48123, "127.0.0.1");
