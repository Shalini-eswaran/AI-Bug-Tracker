
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

function createSslConfig() {
  if (process.env.DB_SSL_CA) {
    return {
      ca: fs.readFileSync(process.env.DB_SSL_CA),
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    };
  }

  return {
    rejectUnauthorized: false,
    minVersion: "TLSv1.2",
  };
}

const readJSON = (file) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8"));

function getId(value, field) {
  if (value === null || value === undefined || value === "") {
    throw new Error(`${field} is missing`);
  }

  const result = String(value);

  if (!/^\d+$/.test(result)) {
    throw new Error(`Invalid ${field}: ${result}`);
  }

  return result;
}

function rawDate(value) {
  return value == null ? "" : String(value);
}

function sqlDate(value) {
  if (value == null || value === "") return null;

  const text = String(value).trim();
  if (!text) return null;

  const buildUtcDate = (year, month, day, hour, minute, second, millisecond) => {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, second, millisecond);
    return date;
  };

  const formatDate = (year, month, day, hour, minute, second, millisecond) => {
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      !Number.isInteger(hour) ||
      !Number.isInteger(minute) ||
      !Number.isInteger(second) ||
      !Number.isInteger(millisecond) ||
      year < 1 ||
      year > 9999 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59 ||
      second < 0 ||
      second > 59 ||
      millisecond < 0 ||
      millisecond > 999
    ) {
      return null;
    }

    const date = buildUtcDate(
      year,
      month,
      day,
      hour,
      minute,
      second,
      millisecond
    );

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    const pad = (number, length = 2) =>
      String(number).padStart(length, "0");

    return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
      `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}`;
  };

  const isoMatch = text.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:?\d{2})?$/
  );

  if (isoMatch) {
    let year = Number(isoMatch[1]);
    let month = Number(isoMatch[2]);
    let day = Number(isoMatch[3]);
    let hour = Number(isoMatch[4]);
    let minute = Number(isoMatch[5]);
    let second = Number(isoMatch[6]);
    const milliseconds = Number(
      isoMatch[7] ? isoMatch[7].padEnd(3, "0") : "0"
    );
    const timezone = isoMatch[8];

    const originalDate = buildUtcDate(
      year,
      month,
      day,
      hour,
      minute,
      second,
      milliseconds
    );

    if (
      year < 1 ||
      year > 9999 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59 ||
      second < 0 ||
      second > 59 ||
      milliseconds < 0 ||
      milliseconds > 999 ||
      originalDate.getUTCFullYear() !== year ||
      originalDate.getUTCMonth() !== month - 1 ||
      originalDate.getUTCDate() !== day
    ) {
      return null;
    }

    if (timezone && timezone !== "Z") {
      const timezoneMatch = timezone.match(/^([+-])(\d{2})(:?)(\d{2})$/);

      if (!timezoneMatch) return null;

      const sign = timezoneMatch[1] === "+" ? 1 : -1;
      const offsetHours = Number(timezoneMatch[2]);
      const offsetMinutes = Number(timezoneMatch[4]);

      if (offsetHours > 14 || offsetMinutes > 59) return null;
      if (offsetHours === 14 && offsetMinutes !== 0) return null;

      let utcMilliseconds =
        buildUtcDate(
          year,
          month,
          day,
          hour,
          minute,
          second,
          milliseconds
        ).getTime() -
        sign * (offsetHours * 60 + offsetMinutes) * 60 * 1000;

      const utcDate = new Date(utcMilliseconds);
      year = utcDate.getUTCFullYear();
      month = utcDate.getUTCMonth() + 1;
      day = utcDate.getUTCDate();
      hour = utcDate.getUTCHours();
      minute = utcDate.getUTCMinutes();
      second = utcDate.getUTCSeconds();
    }

    return formatDate(
      year,
      month,
      day,
      hour,
      minute,
      second,
      milliseconds
    );
  }

  const indianMatch = text.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i
  );

  if (!indianMatch) return null;

  const day = Number(indianMatch[1]);
  const month = Number(indianMatch[2]);
  const year = Number(indianMatch[3]);
  let hour = Number(indianMatch[4]);
  const minute = Number(indianMatch[5]);
  const second = Number(indianMatch[6] || 0);
  const meridiem = indianMatch[7];

  if (meridiem) {
    if (hour < 1 || hour > 12) return null;

    const isPM = meridiem.toUpperCase() === "PM";
    hour = hour === 12 ? (isPM ? 12 : 0) : hour + (isPM ? 12 : 0);
  } else if (hour < 0 || hour > 23) {
    return null;
  }

  return formatDate(year, month, day, hour, minute, second, 0);
}

async function migrate() {
  const users = readJSON("users.json");
  const bugs = readJSON("bugs.json");
  const notifications = readJSON("notifications.json");

  console.log("Loaded JSON records:", {
    users: users.length,
    bugs: bugs.length,
    notifications: notifications.length
  });

  const userMap = new Map(
    users.map(user => [String(user.id), user])
  );

  const bugIds = new Set(
    bugs.map(bug => String(bug.id))
  );

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: createSslConfig(),
    supportBigNumbers: true,
    bigNumberStrings: true
  });

  try {
    await connection.beginTransaction();

    const [counts] = await connection.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM bugs) AS bugs,
        (SELECT COUNT(*) FROM notifications) AS notifications
    `);

    if (
      Number(counts[0].users) !== 0 ||
      Number(counts[0].bugs) !== 0 ||
      Number(counts[0].notifications) !== 0
    ) {
      throw new Error(
        "Tables are not empty. Migration cancelled."
      );
    }

    // 1. Insert users
    for (const user of users) {
      const createdAtRaw =
        user.createdAt == null ? null : String(user.createdAt);

      await connection.execute(
        `INSERT INTO users
        (id, name, email, password, role, created_at_raw, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          getId(user.id, "user ID"),
          user.name,
          user.email,
          user.password,
          user.role,
          createdAtRaw,
          sqlDate(createdAtRaw)
        ]
      );
    }

    // 2. Insert bugs
    for (const bug of bugs) {
      const userId = getId(bug.userId, "bug userId");
      const reporterUser = userMap.get(userId);

      if (!reporterUser) {
        throw new Error(
          `Bug ${bug.id} has an unknown userId`
        );
      }

      const developerId =
        bug.developerId == null
          ? null
          : getId(bug.developerId, "developerId");

      const validDeveloper =
        developerId && userMap.has(developerId);

      const legacyDeveloperId =
        developerId && !validDeveloper
          ? developerId
          : null;

      const reportedAt = rawDate(bug.reportedAt);
      const createdAt = rawDate(bug.createdAt || bug.reportedAt);
      const updatedAt = rawDate(
        bug.updatedAt || bug.createdAt || bug.reportedAt
      );
      const reportedBy =
        bug.reportedBy != null
          ? bug.reportedBy
          : bug.reporter != null
            ? bug.reporter
            : reporterUser.name;
      const reporter =
        bug.reporter != null
          ? bug.reporter
          : bug.reportedBy != null
            ? bug.reportedBy
            : reporterUser.name;
      const reporterEmail =
        bug.reporterEmail != null
          ? bug.reporterEmail
          : bug.reporter_email != null
            ? bug.reporter_email
            : reporterUser.email;
      const aiAnalysisHistory =
        Object.prototype.hasOwnProperty.call(
          bug,
          "aiAnalysisHistory"
        )
          ? JSON.stringify(bug.aiAnalysisHistory)
          : null;

      await connection.execute(
        `INSERT INTO bugs (
          id, title, description,
          reported_by, reporter, reporter_email,
          user_id, status, priority, category,
          developer, developer_id,
          developer_name, developer_email,
          legacy_developer_id,
          reported_at_raw, reported_at,
          created_at_raw, created_at,
          updated_at_raw, updated_at,
          ai_result, ai_analysis_history
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?
        )`,
        [
          getId(bug.id, "bug ID"),
          bug.title,
          bug.description,
          reportedBy,
          reporter,
          reporterEmail,
          userId,
          bug.status,
          bug.priority,
          bug.category || null,
          bug.developer === undefined || bug.developer === null
            ? ""
            : bug.developer,
          validDeveloper ? developerId : null,
          bug.developerName || null,
          bug.developerEmail || null,
          legacyDeveloperId,
          reportedAt,
          sqlDate(bug.reportedAt),
          createdAt,
          sqlDate(bug.createdAt || bug.reportedAt),
          updatedAt,
          sqlDate(bug.updatedAt || bug.createdAt || bug.reportedAt),
          bug.aiResult ? JSON.stringify(bug.aiResult) : null,
          aiAnalysisHistory
        ]
      );
    }

    // 3. Insert notifications
    for (const notification of notifications) {
      const userId = getId(
        notification.userId,
        "notification userId"
      );

      const bugId = getId(
        notification.bugId,
        "notification bugId"
      );

      if (!userMap.has(userId)) {
        throw new Error(
          `Notification ${notification.id} has unknown user`
        );
      }

      if (!bugIds.has(bugId)) {
        throw new Error(
          `Notification ${notification.id} has unknown bug`
        );
      }

      if (!notification.eventKey) {
        throw new Error(
          `Notification ${notification.id} has no eventKey`
        );
      }

      const createdAt = rawDate(notification.createdAt);

      await connection.execute(
        `INSERT INTO notifications (
          id, user_id, bug_id, type, message,
          created_at_raw, created_at, is_read, event_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          notification.id,
          userId,
          bugId,
          notification.type,
          notification.message,
          createdAt,
          sqlDate(notification.createdAt),
          notification.read ? 1 : 0,
          notification.eventKey
        ]
      );
    }

    await connection.commit();

    console.log("Migration completed successfully!");

    const [result] = await connection.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM bugs) AS bugs,
        (SELECT COUNT(*) FROM notifications) AS notifications
    `);

    console.log("Final MySQL record counts:", result[0]);

  } catch (error) {
    await connection.rollback();
    console.error("Migration failed:", error.message);
  } finally {
    await connection.end();
  }
}

migrate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
