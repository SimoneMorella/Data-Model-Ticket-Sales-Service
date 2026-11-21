// PROVIDED FILE - starts the server on port 3000 (npm run dev).
import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const app = buildApp();

app.listen({ port, host: "0.0.0.0" }).then(() => {
  console.log(`listening on http://localhost:${port}`);
});
