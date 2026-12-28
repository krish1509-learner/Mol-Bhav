import express from "express";
import serverApp from "./server/src/app.js";

const app = express();
app.disable("x-powered-by");
app.use(serverApp);

export default app;
