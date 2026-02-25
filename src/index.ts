#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_KEY = process.env.NASA_API_KEY || "DEMO_KEY";
const BASE = "https://api.nasa.gov";

const server = new McpServer({ name: "mcp-nasa", version: "1.0.0" });

async function nasa(path: string, params: Record<string, string> = {}) {
  const url = new URL(path, BASE);
  url.searchParams.set("api_key", API_KEY);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`NASA API ${res.status}: ${await res.text()}`);
  return res.json();
}

server.tool("apod", "Get Astronomy Picture of the Day", {
  date: z.string().optional().describe("Date (YYYY-MM-DD), default today"),
  count: z.number().optional().describe("Return N random images"),
}, async ({ date, count }) => {
  const params: Record<string, string> = {};
  if (date) params.date = date;
  if (count) params.count = String(count);
  const data = await nasa("/planetary/apod", params);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("neo_feed", "Get Near Earth Objects for a date range", {
  start_date: z.string().describe("Start date (YYYY-MM-DD)"),
  end_date: z.string().optional().describe("End date (YYYY-MM-DD), max 7 days from start"),
}, async ({ start_date, end_date }) => {
  const data = await nasa("/neo/rest/v1/feed", { start_date, end_date: end_date || "" });
  return { content: [{ type: "text", text: JSON.stringify({ element_count: data.element_count, near_earth_objects: data.near_earth_objects }, null, 2) }] };
});

server.tool("neo_lookup", "Get details for a specific Near Earth Object", {
  asteroid_id: z.string().describe("SPK-ID of the asteroid"),
}, async ({ asteroid_id }) => {
  const data = await nasa(`/neo/rest/v1/neo/${asteroid_id}`);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("mars_photos", "Get Mars Rover photos", {
  rover: z.enum(["curiosity", "opportunity", "spirit", "perseverance"]).default("curiosity"),
  sol: z.number().optional().describe("Martian sol (day)"),
  earth_date: z.string().optional().describe("Earth date (YYYY-MM-DD)"),
  camera: z.string().optional().describe("Camera name (FHAZ, RHAZ, MAST, CHEMCAM, NAVCAM, etc.)"),
  page: z.number().default(1),
}, async ({ rover, sol, earth_date, camera, page }) => {
  const params: Record<string, string> = { page: String(page) };
  if (sol !== undefined) params.sol = String(sol);
  if (earth_date) params.earth_date = earth_date;
  if (camera) params.camera = camera;
  const data = await nasa(`/mars-photos/api/v1/rovers/${rover}/photos`, params);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("eonet_events", "Get natural events from Earth Observatory (EONET)", {
  category: z.string().optional().describe("Category ID (e.g., wildfires, severeStorms)"),
  days: z.number().optional().describe("Events from last N days"),
  limit: z.number().default(10),
}, async ({ category, days, limit }) => {
  const params: Record<string, string> = { limit: String(limit) };
  if (days) params.days = String(days);
  let path = "/EONET/api/v3/events";
  if (category) path = `/EONET/api/v3/categories/${category}`;
  const data = await nasa(path, params);
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("donki_cme", "Get Coronal Mass Ejection data from DONKI", {
  startDate: z.string().optional().describe("Start date (YYYY-MM-DD)"),
  endDate: z.string().optional().describe("End date (YYYY-MM-DD)"),
}, async ({ startDate, endDate }) => {
  const data = await nasa("/DONKI/CME", { startDate: startDate || "", endDate: endDate || "" });
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

server.tool("exoplanet_query", "Query NASA Exoplanet Archive", {
  where: z.string().optional().describe("SQL WHERE clause (e.g., 'pl_name like \\'Kepler%\\'')"),
  select: z.string().default("pl_name,hostname,disc_year,pl_orbper,pl_rade").describe("Columns to return"),
  limit: z.number().default(10),
}, async ({ where, select, limit }) => {
  const url = new URL("https://exoplanetarchive.ipac.caltech.edu/TAP/sync");
  let query = `SELECT TOP ${limit} ${select} FROM ps`;
  if (where) query += ` WHERE ${where}`;
  url.searchParams.set("query", query);
  url.searchParams.set("format", "json");
  const res = await fetch(url.toString());
  const data = await res.json();
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
