require("dotenv").config();

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const argon2 = require("argon2");
const jwt = require("jsonwebtoken");
const pool = require("./db");

const app = express();
const PORT = process.env.PORT || 5000;

// ======================================================
// JWT SECRET
// ======================================================
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error("❌ JWT_SECRET is missing in .env");
  process.exit(1);
}

// ======================================================
// MIDDLEWARE
// ======================================================
app.use(cors());
app.use(express.json());

const VALID_BUG_STATUSES = new Set([
  "Open",
  "In Progress",
  "Testing",
  "Resolved",
]);

// ======================================================
// HELPER FUNCTIONS
// ======================================================
function jsonId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : String(value);
}

function parseJson(value) {
  if (value == null || typeof value !== "string") return value;
  return JSON.parse(value);
}

function sqlDate(value) {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return date.toISOString().slice(0, 23).replace("T", " ");
}

function rawDate(value) {
  return value == null ? "" : String(value);
}

function mapUser(row) {
  const user = {
    id: jsonId(row.id),
    name: row.name,
    email: row.email,
    password: row.password,
    role: row.role || "user",
  };

  if (row.created_at_raw != null) {
    user.createdAt = row.created_at_raw;
  } else if (row.created_at != null) {
    user.createdAt = row.created_at;
  }

  return user;
}

function mapBug(row) {
  const bug = {
    id: jsonId(row.id),
    title: row.title,
    description: row.description,
    userId: jsonId(row.user_id),
    status: row.status,
    priority: row.priority,
    developer: row.developer,
    developerId:
      row.developer_id == null
        ? row.legacy_developer_id == null
          ? null
          : jsonId(row.legacy_developer_id)
        : jsonId(row.developer_id),
  };

  if (row.reported_by != null) bug.reportedBy = row.reported_by;
  if (row.reporter != null) bug.reporter = row.reporter;
  if (row.reporter_email != null) {
    bug.reporterEmail = row.reporter_email;
  }

  if (row.category != null) bug.category = row.category;
  if (row.developer_name != null) bug.developerName = row.developer_name;
  if (row.developer_email != null) bug.developerEmail = row.developer_email;

  bug.reportedAt =
    row.reported_at_raw != null ? row.reported_at_raw : row.reported_at || "";
  bug.createdAt =
    row.created_at_raw != null ? row.created_at_raw : row.created_at || "";
  bug.updatedAt =
    row.updated_at_raw != null ? row.updated_at_raw : row.updated_at || "";

  const aiResult = parseJson(row.ai_result);
  const aiAnalysisHistory = parseJson(row.ai_analysis_history);

  if (aiResult != null) bug.aiResult = aiResult;
  if (aiAnalysisHistory != null) {
    bug.aiAnalysisHistory = aiAnalysisHistory;
  }

  return bug;
}

function mapNotification(row) {
  return {
    id: row.id,
    userId: jsonId(row.user_id),
    bugId: jsonId(row.bug_id),
    type: row.type,
    message: row.message,
    createdAt:
      row.created_at_raw != null ? row.created_at_raw : row.created_at || "",
    read: Number(row.is_read) === 1,
    eventKey: row.event_key,
  };
}

async function getUsers() {
  const [rows] = await pool.query("SELECT * FROM users ORDER BY id");
  return rows.map(mapUser);
}

async function getUserById(id) {
  if (!/^\d+$/.test(String(id))) return null;

  const [rows] = await pool.execute(
    "SELECT * FROM users WHERE id = ? LIMIT 1",
    [id]
  );
  return rows.length ? mapUser(rows[0]) : null;
}

async function getBugs() {
  const [rows] = await pool.query("SELECT * FROM bugs ORDER BY id");
  return rows.map(mapBug);
}

async function getAssignedDeveloperId(bug) {
  const [developers] = await pool.execute(
    "SELECT id, name, email FROM users WHERE role = ?",
    ["developer"]
  );

  if (
    bug.developerId !== undefined &&
    bug.developerId !== null &&
    bug.developerId !== ""
  ) {
    const assigned = developers.find(
      (developer) => String(developer.id) === String(bug.developerId)
    );
    if (assigned) return String(assigned.id);
  }

  const legacyAssignments = [
    bug.developerName,
    bug.developerEmail,
    bug.developer,
  ]
    .filter(Boolean)
    .map((value) => String(value).trim().toLowerCase());

  const developer = developers.find((user) =>
    legacyAssignments.includes(
      String(user.name || "").trim().toLowerCase()
    ) || legacyAssignments.includes(
      String(user.email || "").trim().toLowerCase()
    )
  );

  return developer ? String(developer.id) : null;
}

async function insertNotifications(connection, items) {
  for (const notification of items) {
    try {
      await connection.execute(
        `INSERT INTO notifications (
          id, user_id, bug_id, type, message,
          created_at_raw, created_at, is_read, event_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          notification.id,
          notification.userId,
          notification.bugId,
          notification.type,
          notification.message,
          notification.createdAt,
          sqlDate(notification.createdAt),
          notification.read ? 1 : 0,
          notification.eventKey,
        ]
      );
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY") throw error;
    }
  }
}

async function withTransaction(callback) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function createNotification(userId, bug, type, message, eventKey) {
  return {
    id: crypto.randomUUID(),
    userId,
    bugId: bug.id,
    type,
    message,
    createdAt: new Date().toISOString(),
    read: false,
    eventKey,
  };
}

async function insertBug(connection, bug, legacyDeveloperId = null) {
  const reportedAt = rawDate(bug.reportedAt);
  const createdAt = rawDate(bug.createdAt || bug.reportedAt);
  const updatedAt = rawDate(
    bug.updatedAt || bug.createdAt || bug.reportedAt
  );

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
      bug.id,
      bug.title,
      bug.description,
      bug.reportedBy ?? null,
      bug.reporter ?? null,
      bug.reporterEmail ?? null,
      bug.userId,
      bug.status,
      bug.priority,
      bug.category ?? null,
      bug.developer ?? "",
      bug.developerId == null ||
        (legacyDeveloperId != null &&
          String(bug.developerId) === String(legacyDeveloperId))
        ? null
        : bug.developerId,
      bug.developerName ?? null,
      bug.developerEmail ?? null,
      legacyDeveloperId,
      reportedAt,
      sqlDate(bug.reportedAt),
      createdAt,
      sqlDate(bug.createdAt || bug.reportedAt),
      updatedAt,
      sqlDate(bug.updatedAt || bug.createdAt || bug.reportedAt),
      bug.aiResult == null ? null : JSON.stringify(bug.aiResult),
      bug.aiAnalysisHistory == null
        ? null
        : JSON.stringify(bug.aiAnalysisHistory),
    ]
  );
}

async function updateBug(connection, bug, legacyDeveloperId = null) {
  const reportedAt = rawDate(bug.reportedAt);
  const createdAt = rawDate(bug.createdAt || bug.reportedAt);
  const updatedAt = rawDate(
    bug.updatedAt || bug.createdAt || bug.reportedAt
  );

  await connection.execute(
    `UPDATE bugs SET
      title = ?, description = ?,
      reported_by = ?, reporter = ?, reporter_email = ?,
      user_id = ?, status = ?, priority = ?, category = ?,
      developer = ?, developer_id = ?,
      developer_name = ?, developer_email = ?,
      legacy_developer_id = ?,
      reported_at_raw = ?, reported_at = ?,
      created_at_raw = ?, created_at = ?,
      updated_at_raw = ?, updated_at = ?,
      ai_result = ?, ai_analysis_history = ?
     WHERE id = ?`,
    [
      bug.title,
      bug.description,
      bug.reportedBy ?? null,
      bug.reporter ?? null,
      bug.reporterEmail ?? null,
      bug.userId,
      bug.status,
      bug.priority,
      bug.category ?? null,
      bug.developer ?? "",
      bug.developerId == null ||
        (legacyDeveloperId != null &&
          String(bug.developerId) === String(legacyDeveloperId))
        ? null
        : bug.developerId,
      bug.developerName ?? null,
      bug.developerEmail ?? null,
      legacyDeveloperId,
      reportedAt,
      sqlDate(bug.reportedAt),
      createdAt,
      sqlDate(bug.createdAt || bug.reportedAt),
      updatedAt,
      sqlDate(bug.updatedAt || bug.createdAt || bug.reportedAt),
      bug.aiResult == null ? null : JSON.stringify(bug.aiResult),
      bug.aiAnalysisHistory == null
        ? null
        : JSON.stringify(bug.aiAnalysisHistory),
      bug.id,
    ]
  );
}

// ======================================================
// JWT AUTHENTICATION MIDDLEWARE
// ======================================================
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];

  const token =
    authHeader &&
    authHeader.startsWith("Bearer ")
      ? authHeader.split(" ")[1]
      : null;

  if (!token) {
    return res.status(401).json({
      message: "Authentication token required.",
    });
  }

  jwt.verify(
    token,
    JWT_SECRET,
    (error, user) => {
      if (error) {
        return res.status(403).json({
          message: "Invalid or expired token.",
        });
      }

      req.user = user;
      next();
    }
  );
}

// ======================================================
// ADMIN AUTHENTICATION MIDDLEWARE
// ======================================================
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      message: "Authentication required.",
    });
  }

  if (req.user.role !== "admin") {
    return res.status(403).json({
      message: "Admin access required.",
    });
  }

  next();
}

// ======================================================
// HOME
// ======================================================
app.get("/", (req, res) => {
  res.json({
    message: "AI Bug Tracking System Backend is running!",
    status: "success",
    port: PORT,
  });
});

// ======================================================
// REGISTER
// ======================================================
app.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message:
          "Name, email and password are required.",
      });
    }

    const strongPassword =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/;

    if (!strongPassword.test(password)) {
      return res.status(400).json({
        message:
          "Password must contain at least 8 characters, including uppercase, lowercase, number and special character.",
      });
    }

    const [existingUsers] = await pool.execute(
      "SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1",
      [email.trim()]
    );

    if (existingUsers.length) {
      return res.status(409).json({
        message: "Email already registered.",
      });
    }

    const hashedPassword = await argon2.hash(
      password,
      {
        type: argon2.argon2id,
      }
    );

    const newUser = {
      id: Date.now(),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: hashedPassword,
      role: "user",
      createdAt: new Date().toISOString(),
    };

    await pool.execute(
      `INSERT INTO users
        (id, name, email, password, role, created_at_raw, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        newUser.id,
        newUser.name,
        newUser.email,
        newUser.password,
        newUser.role,
        newUser.createdAt,
        sqlDate(newUser.createdAt),
      ]
    );

    return res.status(201).json({
      message: "Registration successful.",
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
      },
    });
  } catch (error) {
    console.error("Registration failed.", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Email already registered.",
      });
    }

    return res.status(500).json({
      message: "Registration failed.",
    });
  }
});

// ======================================================
// LOGIN
// ======================================================
app.post("/login", async (req, res) => {
  try {
    const {
      email,
      password,
    } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message:
          "Email and password are required.",
      });
    }

    const [rows] = await pool.execute(
      "SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1",
      [email.trim()]
    );
    const user = rows.length ? mapUser(rows[0]) : null;

    if (!user) {
      return res.status(401).json({
        message:
          "Invalid email or password.",
      });
    }

    let passwordValid = false;

    if (
      typeof user.password === "string" &&
      user.password.startsWith("$argon2")
    ) {
      passwordValid = await argon2.verify(
        user.password,
        password
      );
    } else {
      passwordValid =
        user.password === password;

      if (passwordValid) {
        const upgradedHash =
          await argon2.hash(
            password,
            {
              type: argon2.argon2id,
            }
          );

        user.password = upgradedHash;
        await pool.execute(
          "UPDATE users SET password = ? WHERE id = ?",
          [upgradedHash, user.id]
        );

        console.log(
          `🔐 Password upgraded to Argon2id for ${user.email}`
        );
      }
    }

    if (!passwordValid) {
      return res.status(401).json({
        message:
          "Invalid email or password.",
      });
    }

    if (!user.role) {
      user.role = "user";
      await pool.execute(
        "UPDATE users SET role = ? WHERE id = ?",
        [user.role, user.id]
      );
    }

    console.log("========================================");
    console.log("🔓 LOGIN SUCCESSFUL");
    console.log("Email:", user.email);
    console.log("Role:", user.role);
    console.log("Password verification: Argon2id");
    console.log("========================================");

    const token = jwt.sign(
      {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      JWT_SECRET,
      {
        expiresIn: "2h",
      }
    );

    return res.json({
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);

    return res.status(500).json({
      message: "Login failed.",
    });
  }
});

// ======================================================
// GET CURRENT LOGGED-IN USER
// ======================================================
app.get(
  "/auth/me",
  authenticateToken,
  async (req, res) => {
    try {
      const user = await getUserById(req.user.id);

      if (!user) {
        return res.status(404).json({
          message: "User not found.",
        });
      }

      if (!user.role) {
        user.role = "user";
        await pool.execute(
          "UPDATE users SET role = ? WHERE id = ?",
          [user.role, user.id]
        );
      }

      return res.json({
        message: "Authenticated user.",
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt,
        },
      });
    } catch (error) {
      console.error(
        "Current User Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to fetch current user.",
      });
    }
  }
);

// ======================================================
// GET USERS - ADMIN ONLY
// ======================================================
app.get(
  "/users",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const users = await getUsers();

      const safeUsers = users.map(
        (user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role || "user",
          createdAt: user.createdAt,
        })
      );

      return res.json(safeUsers);
    } catch (error) {
      console.error(
        "Users Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to fetch users.",
      });
    }
  }
);

// ======================================================
// UPDATE USER ROLE - ADMIN ONLY
// ======================================================
app.put(
  "/users/:id/role",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const userId = req.params.id;
      if (!/^\d+$/.test(userId)) {
        return res.status(404).json({
          message: "User not found.",
        });
      }

      const { role } = req.body;

      const allowedRoles = [
        "user",
        "developer",
        "admin",
      ];

      if (!allowedRoles.includes(role)) {
        return res.status(400).json({
          message: "Invalid role.",
        });
      }

      const user = await getUserById(userId);
      if (!user) {
        return res.status(404).json({
          message: "User not found.",
        });
      }

      // Prevent admin from removing
      // their own admin access
      if (
        String(req.user.id) === userId &&
        role !== "admin"
      ) {
        return res.status(400).json({
          message:
            "You cannot remove your own admin role.",
        });
      }

      await pool.execute(
        "UPDATE users SET role = ? WHERE id = ?",
        [role, userId]
      );

      console.log(
        `👑 Role updated: ${user.email} → ${role}`
      );

      return res.json({
        message:
          "User role updated successfully.",
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role,
        },
      });
    } catch (error) {
      console.error(
        "Role Update Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to update user role.",
      });
    }
  }
);

// ======================================================
// NOTIFICATIONS - USER SCOPED
// ======================================================
app.get(
  "/notifications",
  authenticateToken,
  async (req, res) => {
    try {
      const [rows] = await pool.execute(
        "SELECT * FROM notifications WHERE user_id = ?",
        [req.user.id]
      );
      const notifications = rows
        .map(mapNotification)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() -
            new Date(a.createdAt).getTime()
        );

      return res.json(notifications);
    } catch (error) {
      console.error("Get Notifications Error:", error);

      return res.status(500).json({
        message: "Unable to fetch notifications.",
      });
    }
  }
);

app.put(
  "/notifications/read-all",
  authenticateToken,
  async (req, res) => {
    try {
      await pool.execute(
        "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
        [req.user.id]
      );
      const [rows] = await pool.execute(
        "SELECT * FROM notifications WHERE user_id = ?",
        [req.user.id]
      );
      const notifications = rows.map(mapNotification);

      return res.json({
        message: "All notifications marked as read.",
        notifications,
      });
    } catch (error) {
      console.error("Mark All Notifications Read Error:", error);

      return res.status(500).json({
        message: "Unable to mark notifications as read.",
      });
    }
  }
);

app.put(
  "/notifications/:id/read",
  authenticateToken,
  async (req, res) => {
    try {
      const [rows] = await pool.execute(
        "SELECT * FROM notifications WHERE id = ? AND user_id = ? LIMIT 1",
        [req.params.id, req.user.id]
      );

      if (!rows.length) {
        return res.status(404).json({
          message: "Notification not found.",
        });
      }

      if (!rows[0].is_read) {
        await pool.execute(
          "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
          [req.params.id, req.user.id]
        );
      }

      const notification = {
        ...mapNotification(rows[0]),
        read: true,
      };

      return res.json({
        message: "Notification marked as read.",
        notification,
      });
    } catch (error) {
      console.error("Mark Notification Read Error:", error);

      return res.status(500).json({
        message: "Unable to mark notification as read.",
      });
    }
  }
);

// ======================================================
// GET BUGS - ROLE BASED ACCESS
// ======================================================
app.get(
  "/bugs",
  authenticateToken,
  async (req, res) => {
    try {
      const bugs = await getBugs();

      // ==================================================
      // ADMIN → ALL BUGS
      // ==================================================
      if (req.user.role === "admin") {
        console.log(
          `👑 Admin ${req.user.email} viewing all bugs`
        );

        return res.json(bugs);
      }

      // ==================================================
      // DEVELOPER → ASSIGNED BUGS
      // ==================================================
      if (
        req.user.role === "developer"
      ) {
        const developerBugs =
          bugs.filter((bug) => {
            if (
              bug.developerId !== undefined &&
              bug.developerId !== null &&
              bug.developerId !== ""
            ) {
              return (
                String(bug.developerId) ===
                String(req.user.id)
              );
            }

            const userName =
              String(
                req.user.name || ""
              )
                .trim()
                .toLowerCase();

            const userEmail =
              String(
                req.user.email || ""
              )
                .trim()
                .toLowerCase();

            const legacyAssignments = [
              bug.developerName,
              bug.developerEmail,
              bug.developer,
            ]
              .filter(Boolean)
              .map((value) =>
                String(value).trim().toLowerCase()
              );

            return legacyAssignments.some(
              (assignedDeveloper) =>
                assignedDeveloper === userName ||
                assignedDeveloper === userEmail
            );
          });

        console.log(
          `💻 Developer ${req.user.email} viewing assigned bugs: ${developerBugs.length}`
        );

        return res.json(
          developerBugs
        );
      }

      // ==================================================
      // USER → OWN BUGS
      // ==================================================
      const userBugs =
        bugs.filter(
          (bug) => {
            const hasUserId =
              bug.userId !== undefined &&
              bug.userId !== null &&
              bug.userId !== "";

            if (hasUserId) {
              return String(bug.userId) === String(req.user.id);
            }

            return Boolean(
              req.user.email &&
                bug.reporterEmail &&
                String(bug.reporterEmail).trim().toLowerCase() ===
                  String(req.user.email).trim().toLowerCase()
            );
          }
        );

      return res.json(userBugs);
    } catch (error) {
      console.error(
        "Get Bugs Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to fetch bugs.",
      });
    }
  }
);

// ======================================================
// CREATE BUG - PROTECTED
// ======================================================
app.post(
  "/bugs",
  authenticateToken,
  async (req, res) => {
    try {
      const {
        title,
        description,
        reportedBy,
        reporterEmail,
        priority,
        category,
        developer,
        status,
        aiResult,
      } = req.body;

      const hasDeveloperId =
        Object.prototype.hasOwnProperty.call(
          req.body,
          "developerId"
        );
      const hasAssignment =
        Boolean(
          req.body.developerId ||
            req.body.developerName ||
            req.body.developerEmail ||
            (typeof developer === "string" &&
              developer.trim())
        );
      const hasStatus =
        Object.prototype.hasOwnProperty.call(
          req.body,
          "status"
        );

      if (
        req.user.role !== "admin" &&
        hasAssignment
      ) {
        return res.status(403).json({
          message:
            "Only admins can assign bugs to developers.",
        });
      }

      if (
        hasStatus &&
        !VALID_BUG_STATUSES.has(status)
      ) {
        return res.status(400).json({
          message: "Invalid bug status.",
        });
      }

      if (
        req.user.role !== "admin" &&
        hasStatus &&
        status !== "Open"
      ) {
        return res.status(403).json({
          message:
            "Only admins can set the status when creating a bug.",
        });
      }

      if (!title || !description) {
        return res.status(400).json({
          message:
            "Title and description are required.",
        });
      }

      let assignment = {
        developerId: null,
        developerName: "",
        developerEmail: "",
        developer: "",
      };

      if (
        req.user.role === "admin" &&
        hasDeveloperId &&
        req.body.developerId !== null &&
        req.body.developerId !== ""
      ) {
        const assignedDeveloper = await getUserById(
          req.body.developerId
        );

        if (!assignedDeveloper || assignedDeveloper.role !== "developer") {
          return res.status(400).json({
            message:
              "Selected user is not a valid developer.",
          });
        }

        assignment = {
          developerId: assignedDeveloper.id,
          developerName: assignedDeveloper.name,
          developerEmail: assignedDeveloper.email,
          developer: assignedDeveloper.name,
        };
      }

      const newBug = {
        id: Date.now(),

        userId:
          req.user.id,

        title:
          title.trim(),

        description:
          description.trim(),

        reportedBy:
          reportedBy ||
          req.user.name ||
          "Unknown User",

        reporterEmail:
          reporterEmail ||
          req.user.email ||
          "",

        priority:
          priority ||
          "Medium",

        category:
          category ||
          "UI",

        ...assignment,

        status:
          hasStatus ? status : "Open",

        reportedAt:
          new Date().toLocaleString(),

        createdAt:
          new Date().toISOString(),

        updatedAt:
          new Date().toISOString(),

        aiResult:
          aiResult ||
          null,
      };

      const notifications = [];
      const assignedDeveloperId =
        await getAssignedDeveloperId(newBug);
      const eventTimestamp = newBug.updatedAt;

      if (
        assignedDeveloperId &&
        String(assignedDeveloperId) !== String(req.user.id)
      ) {
        notifications.push(
          createNotification(
            assignedDeveloperId,
            newBug,
            "bug-assigned",
            `Bug "${newBug.title}" was assigned to you.`,
            `bug-assigned:${newBug.id}:${assignedDeveloperId}:${eventTimestamp}`
          )
        );

        if (newBug.priority === "High") {
          notifications.push(
            createNotification(
              assignedDeveloperId,
              newBug,
              "high-priority",
              `High-priority bug "${newBug.title}" was assigned to you.`,
              `high-priority:${newBug.id}:${assignedDeveloperId}:${eventTimestamp}`
            )
          );
        }
      }

      await withTransaction(async (connection) => {
        await insertBug(connection, newBug);
        await insertNotifications(connection, notifications);
      });

      console.log(
        `🐛 Bug ${newBug.id} created by ${req.user.email} (${req.user.role})`
      );

      return res.status(201).json({
        message:
          "Bug created successfully.",
        bug: newBug,
      });
    } catch (error) {
      console.error(
        "Create Bug Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to create bug.",
      });
    }
  }
);

// ======================================================
// UPDATE BUG - ROLE BASED
// ======================================================
app.put(
  "/bugs/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const bugId = req.params.id;
      if (!/^\d+$/.test(bugId)) {
        return res.status(404).json({
          message: "Bug not found.",
        });
      }

      const [bugRows] = await pool.execute(
        "SELECT * FROM bugs WHERE id = ? LIMIT 1",
        [bugId]
      );

      if (!bugRows.length) {
        return res.status(404).json({
          message:
            "Bug not found.",
        });
      }

      const oldBug = mapBug(bugRows[0]);
      const oldLegacyDeveloperId =
        bugRows[0].legacy_developer_id == null
          ? null
          : jsonId(bugRows[0].legacy_developer_id);
      const hasStatus =
        Object.prototype.hasOwnProperty.call(
          req.body,
          "status"
        );

      if (
        hasStatus &&
        !VALID_BUG_STATUSES.has(req.body.status)
      ) {
        return res.status(400).json({
          message: "Invalid bug status.",
        });
      }

      // ==================================================
      // ADMIN → ANY BUG
      // ==================================================
      if (
        req.user.role === "admin"
      ) {
        // Full access
      }

      // ==================================================
      // DEVELOPER → ONLY ASSIGNED BUG
      // ==================================================
      else if (
        req.user.role ===
        "developer"
      ) {
        const hasDeveloperId =
          oldBug.developerId !== undefined &&
          oldBug.developerId !== null &&
          oldBug.developerId !== "";
        const developerName =
          String(
            req.user.name || ""
          )
            .trim()
            .toLowerCase();

        const developerEmail =
          String(
            req.user.email || ""
          )
            .trim()
            .toLowerCase();

        const isAssignedDeveloper = hasDeveloperId
          ? String(oldBug.developerId) ===
            String(req.user.id)
          : [
              oldBug.developerName,
              oldBug.developerEmail,
              oldBug.developer,
            ]
              .filter(Boolean)
              .some((assignedDeveloper) => {
                const normalizedAssignment =
                  String(assignedDeveloper)
                    .trim()
                    .toLowerCase();

                return (
                  normalizedAssignment ===
                    developerName ||
                  normalizedAssignment ===
                    developerEmail
                );
              });

        if (!isAssignedDeveloper) {
          return res.status(403).json({
            message:
              "You can only update bugs assigned to you.",
          });
        }
      }

      // ==================================================
      // USER → ONLY OWN BUG
      // ==================================================
      else {
        if (
          String(oldBug.userId) !==
          String(req.user.id)
        ) {
          return res.status(403).json({
            message:
              "You are not allowed to update this bug.",
          });
        }
      }

      if (
        hasStatus &&
        req.body.status !== oldBug.status &&
        req.user.role !== "admin" &&
        req.user.role !== "developer"
      ) {
        return res.status(403).json({
          message:
            "Only admins or the assigned developer can change bug status.",
        });
      }

      const assignmentFields = [
        "developerId",
        "developerName",
        "developerEmail",
        "developer",
      ];
      const hasDeveloperId =
        Object.prototype.hasOwnProperty.call(
          req.body,
          "developerId"
        );

      if (req.user.role !== "admin") {
        const assignmentChanged =
          assignmentFields.some(
            (field) =>
              Object.prototype.hasOwnProperty.call(
                req.body,
                field
              ) &&
              String(req.body[field] || "") !==
                String(oldBug[field] || "")
          );

        if (assignmentChanged) {
          return res.status(403).json({
            message:
              "Only admins can assign bugs to developers.",
          });
        }
      }

      let assignment = Object.fromEntries(
        assignmentFields.map((field) => [
          field,
          oldBug[field] || (field === "developerId" ? null : ""),
        ])
      );

      if (req.user.role === "admin" && hasDeveloperId) {
        if (
          req.body.developerId === null ||
          req.body.developerId === ""
        ) {
          assignment = {
            developerId: null,
            developerName: "",
            developerEmail: "",
            developer: "",
          };
        } else {
          const assignedDeveloper = await getUserById(
            req.body.developerId
          );

          if (!assignedDeveloper || assignedDeveloper.role !== "developer") {
            return res.status(400).json({
              message:
                "Selected user is not a valid developer.",
            });
          }

          assignment = {
            developerId: assignedDeveloper.id,
            developerName: assignedDeveloper.name,
            developerEmail: assignedDeveloper.email,
            developer: assignedDeveloper.name,
          };
        }
      }

      const updatedBug = {
        ...oldBug,
        ...req.body,
        ...assignment,

        // Never allow these values
        // to be changed
        id: oldBug.id,
        userId: oldBug.userId,

        updatedAt:
          new Date().toISOString(),
      };

      const notifications = [];
      const oldDeveloperId =
        await getAssignedDeveloperId(oldBug);
      const updatedDeveloperId =
        await getAssignedDeveloperId(updatedBug);
      const assignmentChanged =
        oldDeveloperId !== updatedDeveloperId;
      const eventTimestamp = updatedBug.updatedAt;

      if (
        assignmentChanged &&
        updatedDeveloperId &&
        String(updatedDeveloperId) !== String(req.user.id)
      ) {
        const wasPreviouslyAssigned =
          oldDeveloperId !== null;

        notifications.push(
          createNotification(
            updatedDeveloperId,
            updatedBug,
            "bug-assigned",
            wasPreviouslyAssigned
              ? `Bug "${updatedBug.title}" was reassigned to you.`
              : `Bug "${updatedBug.title}" was assigned to you.`,
            `bug-assigned:${updatedBug.id}:${oldDeveloperId || "none"}:${updatedDeveloperId}:${eventTimestamp}`
          )
        );
      }

      if (
        hasStatus &&
        req.body.status !== oldBug.status
      ) {
        const recipients = new Set([
          oldBug.userId,
          updatedDeveloperId,
        ].filter(
          (userId) =>
            userId !== undefined &&
            userId !== null &&
            userId !== ""
        ).map(String));

        recipients.delete(String(req.user.id));

        for (const recipientId of recipients) {
          notifications.push(
            createNotification(
              recipientId,
              updatedBug,
              "bug-status",
              `Bug "${updatedBug.title}" status changed to ${updatedBug.status}.`,
              `bug-status:${updatedBug.id}:${recipientId}:${oldBug.status}:${updatedBug.status}:${eventTimestamp}`
            )
          );
        }
      }

      if (
        updatedBug.priority === "High" &&
        updatedDeveloperId &&
        (
          oldBug.priority !== "High" ||
          assignmentChanged
        ) &&
        String(updatedDeveloperId) !== String(req.user.id)
      ) {
        notifications.push(
          createNotification(
            updatedDeveloperId,
            updatedBug,
            "high-priority",
            `High-priority bug "${updatedBug.title}" is assigned to you.`,
            `high-priority:${updatedBug.id}:${updatedDeveloperId}:${eventTimestamp}`
          )
        );
      }

      const legacyDeveloperId =
        req.user.role === "admin" && hasDeveloperId
          ? null
          : oldLegacyDeveloperId;

      await withTransaction(async (connection) => {
        await updateBug(connection, updatedBug, legacyDeveloperId);
        await insertNotifications(connection, notifications);
      });

      console.log(
        `✏️ Bug ${bugId} updated by ${req.user.email} (${req.user.role})`
      );

      return res.json({
        message:
          "Bug updated successfully.",
        bug: updatedBug,
      });
    } catch (error) {
      console.error(
        "Update Bug Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to update bug.",
      });
    }
  }
);

// ======================================================
// DELETE BUG - ROLE BASED
// ======================================================
app.delete(
  "/bugs/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const bugId = req.params.id;
      if (!/^\d+$/.test(bugId)) {
        return res.status(404).json({
          message: "Bug not found.",
        });
      }

      const [rows] = await pool.execute(
        "SELECT * FROM bugs WHERE id = ? LIMIT 1",
        [bugId]
      );

      if (!rows.length) {
        return res.status(404).json({
          message:
            "Bug not found.",
        });
      }

      const bug = mapBug(rows[0]);

      // ==================================================
      // ADMIN → ANY BUG
      // ==================================================
      if (
        req.user.role === "admin"
      ) {
        // Full access
      }

      // ==================================================
      // DEVELOPER → CANNOT DELETE
      // ==================================================
      else if (
        req.user.role ===
        "developer"
      ) {
        return res.status(403).json({
          message:
            "Developers are not allowed to delete bugs.",
        });
      }

      // ==================================================
      // USER → ONLY OWN BUG
      // ==================================================
      else {
        if (
          String(bug.userId) !==
          String(req.user.id)
        ) {
          return res.status(403).json({
            message:
              "You are not allowed to delete this bug.",
          });
        }
      }

      await withTransaction(async (connection) => {
        await connection.execute(
          "DELETE FROM notifications WHERE bug_id = ?",
          [bugId]
        );
        await connection.execute(
          "DELETE FROM bugs WHERE id = ?",
          [bugId]
        );
      });

      console.log(
        `🗑️ Bug ${bugId} deleted by ${req.user.email} (${req.user.role})`
      );

      return res.json({
        message:
          "Bug deleted successfully.",
      });
    } catch (error) {
      console.error(
        "Delete Bug Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to delete bug.",
      });
    }
  }
);

// ======================================================
// 🤖 AI BUG ANALYSIS
// ======================================================
app.post(
  "/analyze-bug",
  (req, res) => {
    try {
      const {
        title,
        description,
      } = req.body;

      if (
        !description ||
        !description.trim()
      ) {
        return res.status(400).json({
          message:
            "Bug description is required.",
        });
      }

      const bugTitle =
        (title || "")
          .trim()
          .toLowerCase();

      const bugDescription =
        description
          .trim()
          .toLowerCase();

      const text =
        `${bugTitle} ${bugDescription}`;

      let category = "UI";
      let priority = "Low";
      let severity = "Minor";

      let cause =
        "The issue may be related to the frontend component, page state or user interaction.";

      let suggestion =
        "Inspect the affected component, reproduce the issue and check the browser console.";

      let suggestedFix =
        "Check the affected React component, event handler and state updates, then verify the UI behavior.";

      let priorityRecommendation =
        "The issue can be handled during normal development activities.";

      let confidence = 70;

      // ==================================================
      // CATEGORY DETECTION
      // ==================================================

      if (
        text.includes("database") ||
        text.includes("mysql") ||
        text.includes("mongodb") ||
        text.includes("mongo") ||
        text.includes("sql") ||
        text.includes("query") ||
        text.includes("table") ||
        text.includes("record") ||
        text.includes("data not saved") ||
        text.includes("data not storing") ||
        text.includes("data missing") ||
        text.includes("db ")
      ) {
        category = "Database";

        cause =
          "The issue may be related to database connectivity, queries, tables, records or database operations.";

        suggestion =
          "Check the database connection, SQL/query syntax, table structure and database logs.";

        suggestedFix =
          "Verify the database configuration, test the database connection, inspect the failing query and confirm that the required table or record exists.";

        confidence = 94;
      }

      else if (
        text.includes("api") ||
        text.includes("endpoint") ||
        text.includes("axios") ||
        text.includes("fetch") ||
        text.includes("http") ||
        text.includes("request") ||
        text.includes("response") ||
        text.includes("rest api") ||
        text.includes("api call") ||
        text.includes("404") ||
        text.includes("500")
      ) {
        category = "API";

        cause =
          "The issue may be caused by an API endpoint, HTTP request, response handling or backend communication problem.";

        suggestion =
          "Check the API URL, HTTP method, request payload, response status and backend logs.";

        suggestedFix =
          "Verify the API endpoint and HTTP method, inspect the request payload, check the server response and handle the returned error status correctly.";

        confidence = 93;
      }

      else if (
        text.includes("backend") ||
        text.includes("server") ||
        text.includes("node") ||
        text.includes("express") ||
        text.includes("route") ||
        text.includes("middleware") ||
        text.includes("server-side") ||
        text.includes("server side")
      ) {
        category = "Backend";

        cause =
          "The issue may be related to backend logic, server routes, middleware or server-side processing.";

        suggestion =
          "Check the backend route, middleware, request validation, server logs and backend processing logic.";

        suggestedFix =
          "Inspect the affected Express route and backend logic, verify middleware and request validation, then check server logs for the actual failure.";

        confidence = 91;
      }

      else if (
        text.includes("frontend") ||
        text.includes("react") ||
        text.includes("component") ||
        text.includes("page") ||
        text.includes("screen") ||
        text.includes("button") ||
        text.includes("form") ||
        text.includes("input") ||
        text.includes("display") ||
        text.includes("mobile") ||
        text.includes("website") ||
        text.includes("layout") ||
        text.includes("design") ||
        text.includes("footer") ||
        text.includes("css")
      ) {
        category = "UI";

        cause =
          "The issue may be related to the frontend component, page layout, state management, responsive design or user interaction.";

        suggestion =
          "Inspect the React component, CSS layout, browser console, state management and user interaction logic.";

        suggestedFix =
          "Check the affected React component and CSS rules, inspect event handlers and state updates, then test the page across the affected screen size.";

        confidence = 90;
      }

      // ==================================================
      // PRIORITY KEYWORDS
      // ==================================================

      const criticalKeywords = [
        "system down",
        "server down",
        "production down",
        "data loss",
        "data deleted",
        "database deleted",
        "payment failed",
        "payment failure",
        "payment not working",
        "payment unavailable",
        "security breach",
        "unauthorized access",
        "hacked",
        "hack",
        "application crash",
        "app crash",
        "system crash",
        "server crash",
        "crashed",
      ];

      const highKeywords = [
        "500 error",
        "500 status",
        "404 error",
        "404",
        "500",
        "failed",
        "failure",
        "error",
        "broken",
        "not working",
        "does not work",
        "doesn't work",
        "blocked",
        "unable",
        "exception",
        "authentication error",
        "login error",
        "database error",
        "api error",
        "server error",
        "cannot connect",
        "connection failed",
        "wrong data",
        "data not saved",
        "data not storing",
        "order failed",
        "checkout failed",
        "cannot place order",
        "unable to place order",
        "cannot login",
        "unable to login",
      ];

      const mediumKeywords = [
        "slow",
        "delay",
        "timeout",
        "loading",
        "not responding",
        "takes too long",
        "intermittent",
        "sometimes",
        "performance",
        "latency",
        "mobile",
        "responsive",
        "responsiveness",
        "validation",
        "incorrect display",
        "not visible",
        "hidden",
        "not clickable",
        "cannot click",
        "can't click",
      ];

      const lowKeywords = [
        "color",
        "colour",
        "font",
        "alignment",
        "spacing",
        "margin",
        "padding",
        "icon",
        "text",
        "label",
        "button size",
        "small button",
        "large button",
        "layout",
        "design",
        "style",
        "cosmetic",
        "background",
        "border",
      ];

      const hasCriticalKeyword =
        criticalKeywords.some(
          (keyword) =>
            text.includes(keyword)
        );

      const hasHighKeyword =
        highKeywords.some(
          (keyword) =>
            text.includes(keyword)
        );

      const hasMediumKeyword =
        mediumKeywords.some(
          (keyword) =>
            text.includes(keyword)
        );

      const hasLowKeyword =
        lowKeywords.some(
          (keyword) =>
            text.includes(keyword)
        );

      // ==================================================
      // PRIORITY DECISION
      // ==================================================

      if (hasCriticalKeyword) {
        priority = "High";
        severity = "Critical";

        priorityRecommendation =
          "Immediate attention recommended because the issue may affect system availability, security, payment or data integrity.";

        confidence =
          Math.max(confidence, 97);
      }

      else if (hasHighKeyword) {
        priority = "High";
        severity = "Major";

        priorityRecommendation =
          "High priority recommended because the reported issue may prevent an important application feature from working correctly.";

        confidence =
          Math.max(confidence, 94);
      }

      else if (hasMediumKeyword) {
        priority = "Medium";
        severity = "Moderate";

        priorityRecommendation =
          "Medium priority recommended because the issue affects performance, usability or accessibility but may not completely block the application.";

        confidence =
          Math.max(confidence, 90);
      }

      else if (hasLowKeyword) {
        priority = "Low";
        severity = "Minor";

        priorityRecommendation =
          "Low priority recommended because the issue appears mainly cosmetic or related to minor UI presentation.";

        confidence =
          Math.max(confidence, 88);
      }

      // ==================================================
      // DATABASE PRIORITY
      // ==================================================

      if (category === "Database") {
        if (
          text.includes("data not saved") ||
          text.includes("data not storing") ||
          text.includes("data missing") ||
          text.includes("cannot connect") ||
          text.includes("connection failed") ||
          text.includes("database error") ||
          text.includes("query error") ||
          text.includes("database failure")
        ) {
          priority = "High";
          severity = "Major";

          priorityRecommendation =
            "High priority recommended because database operations or data availability are affected.";

          confidence =
            Math.max(confidence, 97);
        }

        if (
          text.includes("data loss") ||
          text.includes("data deleted") ||
          text.includes("database deleted")
        ) {
          priority = "High";
          severity = "Critical";

          priorityRecommendation =
            "Immediate attention recommended because data integrity may be affected.";

          confidence = 99;
        }
      }

      // ==================================================
      // API PRIORITY
      // ==================================================

      if (category === "API") {
        if (
          text.includes("404") ||
          text.includes("500") ||
          text.includes("api error") ||
          text.includes("failed") ||
          text.includes("failure") ||
          text.includes("not working") ||
          text.includes("error")
        ) {
          priority = "High";
          severity = "Major";

          priorityRecommendation =
            "High priority recommended because the API is failing or returning an incorrect response.";

          confidence =
            Math.max(confidence, 96);
        }

        if (
          text.includes("payment") ||
          text.includes("security") ||
          text.includes("authentication")
        ) {
          priority = "High";
          severity = "Critical";

          priorityRecommendation =
            "Immediate attention recommended because the API issue affects a critical application function.";

          confidence =
            Math.max(confidence, 98);
        }
      }

      // ==================================================
      // BACKEND PRIORITY
      // ==================================================

      if (category === "Backend") {
        if (
          text.includes("server down") ||
          text.includes("server crash") ||
          text.includes("system down") ||
          text.includes("crashed")
        ) {
          priority = "High";
          severity = "Critical";

          priorityRecommendation =
            "Immediate attention recommended because the backend service may be unavailable.";

          confidence =
            Math.max(confidence, 98);
        }

        else if (
          text.includes("server error") ||
          text.includes("backend error") ||
          text.includes("not working") ||
          text.includes("failed") ||
          text.includes("failure")
        ) {
          priority = "High";
          severity = "Major";

          priorityRecommendation =
            "High priority recommended because an important backend function may be failing.";

          confidence =
            Math.max(confidence, 95);
        }
      }

      // ==================================================
      // UI PRIORITY
      // ==================================================

      if (category === "UI") {
        if (
          text.includes("cannot click") ||
          text.includes("can't click") ||
          text.includes("not clickable") ||
          text.includes("blocked") ||
          text.includes("button not working") ||
          text.includes("form not working")
        ) {
          priority = "Medium";
          severity = "Moderate";

          priorityRecommendation =
            "Medium priority recommended because the user interaction is blocked.";

          confidence =
            Math.max(confidence, 93);
        }

        if (
          text.includes("hidden") ||
          text.includes("not visible") ||
          text.includes("mobile") ||
          text.includes("responsive")
        ) {
          priority = "Medium";
          severity = "Moderate";

          priorityRecommendation =
            "Medium priority recommended because the issue affects usability or responsive behavior.";

          confidence =
            Math.max(confidence, 91);
        }
      }

      // ==================================================
      // FINAL AI RESULT
      // ==================================================
      const result = {
        priority,
        category,
        severity,
        cause,
        suggestion,
        suggestedFix,
        priorityRecommendation,
        confidence,
        analyzedAt:
          new Date().toISOString(),
      };

      console.log("========================================");
      console.log("🤖 AI BUG ANALYSIS");
      console.log("Title:", bugTitle);
      console.log("Description:", bugDescription);
      console.log("Category:", category);
      console.log("Priority:", priority);
      console.log("Severity:", severity);
      console.log("Confidence:", confidence + "%");
      console.log("Suggested Fix:", suggestedFix);
      console.log("========================================");

      return res.json(result);
    } catch (error) {
      console.error(
        "AI Analysis Error:",
        error
      );

      return res.status(500).json({
        message:
          "AI bug analysis failed.",
      });
    }
  }
);

// ======================================================
// 🤖 DUPLICATE BUG DETECTION
// ======================================================
app.post(
  "/check-duplicate-bug",
  async (req, res) => {
    try {
      const {
        title,
        description,
      } = req.body;

      if (!title || !description) {
        return res.status(400).json({
          message:
            "Bug title and description are required.",
        });
      }

      const bugs = await getBugs();

      const newTitle =
        title.trim().toLowerCase();

      const newDescription =
        description.trim().toLowerCase();

      const stopWords = [
        "the",
        "a",
        "an",
        "is",
        "are",
        "was",
        "were",
        "and",
        "or",
        "to",
        "in",
        "on",
        "for",
        "of",
        "with",
        "not",
        "unable",
        "issue",
        "problem",
        "bug",
        "error",
      ];

      const getWords = (text) => {
        return text
          .replace(
            /[^a-z0-9\s]/g,
            " "
          )
          .split(/\s+/)
          .filter(
            (word) =>
              word.length > 2 &&
              !stopWords.includes(word)
          );
      };

      const newWords = new Set([
        ...getWords(newTitle),
        ...getWords(newDescription),
      ]);

      const duplicateCandidates =
        bugs
          .map((bug) => {
            const oldText =
              `${bug.title} ${bug.description}`
                .toLowerCase();

            const oldWords = new Set(
              getWords(oldText)
            );

            if (
              newWords.size === 0 ||
              oldWords.size === 0
            ) {
              return null;
            }

            const commonWords = [
              ...newWords,
            ].filter(
              (word) =>
                oldWords.has(word)
            );

            const totalWords =
              new Set([
                ...newWords,
                ...oldWords,
              ]).size;

            const similarity =
              totalWords === 0
                ? 0
                : Math.round(
                    (commonWords.length /
                      totalWords) *
                      100
                  );

            return {
              bug,
              similarity,
              commonWords,
            };
          })
          .filter(
            (item) => item !== null
          )
          .filter(
            (item) =>
              item.similarity >= 30
          )
          .sort(
            (a, b) =>
              b.similarity -
              a.similarity
          );

      if (
        duplicateCandidates.length > 0
      ) {
        const topMatch =
          duplicateCandidates[0];

        return res.json({
          isDuplicate: true,
          similarity:
            topMatch.similarity,
          matchedBug:
            topMatch.bug,
          commonWords:
            topMatch.commonWords,
          message:
            "A similar bug already exists.",
        });
      }

      return res.json({
        isDuplicate: false,
        similarity: 0,
        matchedBug: null,
        commonWords: [],
        message:
          "No similar bug found.",
      });
    } catch (error) {
      console.error(
        "Duplicate Detection Error:",
        error
      );

      return res.status(500).json({
        message:
          "Unable to check duplicate bugs.",
      });
    }
  }
);

// ======================================================
// START SERVER
// ======================================================
app.listen(
  PORT,
  () => {
    console.log(
      `🚀 AI Bug Tracking Server listening on port ${PORT}`
    );
  }
);