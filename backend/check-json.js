
const fs = require("fs");
const path = require("path");

const files = ["users.json", "bugs.json", "notifications.json"];

for (const file of files) {
  const filePath = path.join(__dirname, file);

  if (!fs.existsSync(filePath)) {
    console.log(`\n${file}: FILE NOT FOUND`);
    continue;
  }

  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

  console.log(`\n========== ${file} ==========`);
  console.log("Total records:", data.length);

  if (data.length > 0) {
    console.log("Field names:", Object.keys(data[0]));
    console.log(
      "Sample structure:",
      JSON.stringify(
        Object.fromEntries(
          Object.entries(data[0]).map(([key, value]) => [
            key,
            key.toLowerCase().includes("password")
              ? "[REDACTED]"
              : Array.isArray(value)
              ? "[ARRAY]"
              : value !== null && typeof value === "object"
              ? "[OBJECT]"
              : typeof value
          ])
        ),
        null,
        2
      )
    );
  }
}