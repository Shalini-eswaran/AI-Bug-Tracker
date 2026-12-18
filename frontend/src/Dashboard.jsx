import { useEffect, useLayoutEffect, useRef, useState } from "react";
import axios from "axios";
import {
  BUG_STATUSES,
  getBugStatus,
  getStatusClass,
} from "./bugStatus";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import API_URL from "./api";

function getNotificationAuthConfig() {
  const token = localStorage.getItem("token");

  if (!token) {
    throw new Error("Authentication token is missing.");
  }

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
}

function Dashboard({
  bugs = [],
  currentUser,
  bugsLoading = false,
  bugsError = "",
  onRetryBugs,
  onReportBug,
  onLogout,
  onViewBug,
  onAdminUsers,
  onReports,
}) {
  // =========================
  // FILTER STATES
  // =========================

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [developerFilter, setDeveloperFilter] = useState("All");
  const [sortBy, setSortBy] = useState("latest");
  const [notifications, setNotifications] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationActionId, setNotificationActionId] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [notificationPanelPosition, setNotificationPanelPosition] =
    useState(null);
  const notificationBellRef = useRef(null);

  useLayoutEffect(() => {
    if (!notificationsOpen) {
      setNotificationPanelPosition(null);
      return;
    }

    const updateNotificationPanelPosition = () => {
      if (!window.matchMedia("(max-width: 700px)").matches) {
        setNotificationPanelPosition(null);
        return;
      }

      const bell = notificationBellRef.current;

      if (!bell) {
        return;
      }

      const bellBounds = bell.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const gutter = Math.min(12, viewportWidth / 2);
      const panelWidth = Math.min(300, viewportWidth - gutter * 2);
      const centeredLeft =
        bellBounds.left + bellBounds.width / 2 - panelWidth / 2;
      const left = Math.max(
        gutter,
        Math.min(centeredLeft, viewportWidth - gutter - panelWidth)
      );

      setNotificationPanelPosition({
        top: bellBounds.bottom + 13,
        left,
      });
    };

    updateNotificationPanelPosition();
    window.addEventListener("resize", updateNotificationPanelPosition);
    window.addEventListener("scroll", updateNotificationPanelPosition, true);

    return () => {
      window.removeEventListener("resize", updateNotificationPanelPosition);
      window.removeEventListener(
        "scroll",
        updateNotificationPanelPosition,
        true
      );
    };
  }, [notificationsOpen]);

  useEffect(() => {
    let isActive = true;

    const loadNotifications = async () => {
      try {
        const response = await axios.get(
          `${API_URL}/notifications`,
          getNotificationAuthConfig()
        );

        if (!Array.isArray(response.data)) {
          throw new Error("Unexpected notifications response.");
        }

        if (isActive) {
          setNotifications(response.data);
          setNotificationError("");
        }
      } catch (error) {
        console.error("Load Notifications Error:", error);

        if (isActive) {
          setNotificationError(
            error.response?.data?.message ||
              error.message ||
              "Unable to load notifications."
          );
        }
      } finally {
        if (isActive) {
          setNotificationsLoading(false);
        }
      }
    };

    loadNotifications();
    const refreshInterval = window.setInterval(
      loadNotifications,
      30000
    );

    return () => {
      isActive = false;
      window.clearInterval(refreshInterval);
    };
  }, [currentUser?.id]);

  const unreadNotificationCount = notifications.filter(
    (notification) => !notification.read
  ).length;

  const handleMarkNotificationRead = async (notificationId) => {
    setNotificationActionId(notificationId);
    setNotificationError("");

    try {
      const response = await axios.put(
        `${API_URL}/notifications/${notificationId}/read`,
        {},
        getNotificationAuthConfig()
      );
      const updatedNotification = response.data.notification;

      if (!updatedNotification) {
        throw new Error("Unexpected notification update response.");
      }

      setNotifications((currentNotifications) =>
        currentNotifications.map((notification) =>
          notification.id === updatedNotification.id
            ? updatedNotification
            : notification
        )
      );
    } catch (error) {
      console.error("Mark Notification Read Error:", error);
      setNotificationError(
        error.response?.data?.message ||
          error.message ||
          "Unable to mark notification as read."
      );
    } finally {
      setNotificationActionId("");
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    setNotificationActionId("all");
    setNotificationError("");

    try {
      const response = await axios.put(
        `${API_URL}/notifications/read-all`,
        {},
        getNotificationAuthConfig()
      );

      if (!Array.isArray(response.data.notifications)) {
        throw new Error("Unexpected notifications update response.");
      }

      setNotifications(response.data.notifications);
    } catch (error) {
      console.error("Mark All Notifications Read Error:", error);
      setNotificationError(
        error.response?.data?.message ||
          error.message ||
          "Unable to mark notifications as read."
      );
    } finally {
      setNotificationActionId("");
    }
  };

  // =========================
  // CURRENT USER
  // =========================

  const userName =
    currentUser?.name ||
    localStorage.getItem("userName") ||
    "User";

  const userRole =
    currentUser?.role ||
    localStorage.getItem("userRole") ||
    "user";

  const isAdmin = userRole === "admin";
  const isDeveloper = userRole === "developer";

  // =========================
  // STATISTICS
  // =========================

  const total = bugs.length;

  const open = bugs.filter(
    (bug) => getBugStatus(bug) === "Open"
  ).length;

  const progress = bugs.filter(
    (bug) => getBugStatus(bug) === "In Progress"
  ).length;

  const testing = bugs.filter(
    (bug) => getBugStatus(bug) === "Testing"
  ).length;

  const resolved = bugs.filter(
    (bug) => getBugStatus(bug) === "Resolved"
  ).length;

  const critical = bugs.filter(
    (bug) => bug.priority === "Critical"
  ).length;

  const high = bugs.filter(
    (bug) => bug.priority === "High"
  ).length;

  const medium = bugs.filter(
    (bug) => bug.priority === "Medium"
  ).length;

  const low = bugs.filter(
    (bug) => bug.priority === "Low"
  ).length;

  // =========================
  // CATEGORY STATISTICS
  // =========================

  const categoryChartData = Array.from(
    bugs.reduce((categories, bug) => {
      const category = String(bug.category || "").trim();

      if (category) {
        categories.set(
          category,
          (categories.get(category) || 0) + 1
        );
      }

      return categories;
    }, new Map())
  ).map(([name, count]) => ({ name, count }));

  // =========================
  // DEVELOPER LIST
  // =========================

  const developers = Array.from(
    new Map(
      bugs
        .map((bug) => {
          const name =
            bug.developerName ||
            bug.developerEmail ||
            bug.developer ||
            "";

          if (!name && bug.developerId == null) {
            return null;
          }

          const hasDeveloperId =
            bug.developerId !== undefined &&
            bug.developerId !== null &&
            bug.developerId !== "";
          const id = hasDeveloperId
            ? String(bug.developerId)
            : `legacy:${name.trim().toLowerCase()}`;

          return [id, { id, name }];
        })
        .filter(Boolean)
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name));

  const bugMatchesDeveloper = (bug, developer) => {
    const hasDeveloperId =
      bug.developerId !== undefined &&
      bug.developerId !== null &&
      bug.developerId !== "";

    if (hasDeveloperId) {
      return String(bug.developerId) === developer.id;
    }

    return (
      developer.id.startsWith("legacy:") &&
      (
        bug.developerName ||
        bug.developerEmail ||
        bug.developer ||
        ""
      ).trim().toLowerCase() ===
        developer.name.trim().toLowerCase()
    );
  };

  // =========================
  // CHART DATA
  // =========================

  const statusChartData = BUG_STATUSES.map((status) => ({
    name: status,
    count: bugs.filter(
      (bug) => getBugStatus(bug) === status
    ).length,
  }));

  const priorityChartData = [
    {
      name: "Critical",
      count: critical,
    },
    {
      name: "High",
      count: high,
    },
    {
      name: "Medium",
      count: medium,
    },
    {
      name: "Low",
      count: low,
    },
  ];

  // =========================
  // DEVELOPER ANALYTICS
  // =========================

  const developerStats = developers
    .map((developer) => {
      const developerBugs = bugs.filter(
        (bug) => bugMatchesDeveloper(bug, developer)
      );

      const developerTotal = developerBugs.length;

      const developerOpen = developerBugs.filter(
        (bug) => getBugStatus(bug) === "Open"
      ).length;

      const developerProgress = developerBugs.filter(
        (bug) => getBugStatus(bug) === "In Progress"
      ).length;

      const developerTesting = developerBugs.filter(
        (bug) => getBugStatus(bug) === "Testing"
      ).length;

      const developerResolved = developerBugs.filter(
        (bug) => getBugStatus(bug) === "Resolved"
      ).length;

      const developerHigh = developerBugs.filter(
        (bug) => bug.priority === "High"
      ).length;

      const developerResolvedPercentage =
        developerTotal === 0
          ? 0
          : Math.round(
              (developerResolved / developerTotal) * 100
            );

      return {
        name: developer.name,
        total: developerTotal,
        open: developerOpen,
        progress: developerProgress,
        testing: developerTesting,
        resolved: developerResolved,
        high: developerHigh,
        resolvedPercentage: developerResolvedPercentage,
      };
    })
    .sort((a, b) => b.total - a.total);

  // =========================
  // FILTER + SEARCH + SORT
  // =========================

  const getBugTimestamp = (bug) => {
    const parseDate = (value, dayFirst) => {
      if (!value) {
        return null;
      }

      const localDateMatch = String(value).match(
        /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i
      );

      if (localDateMatch) {
        const first = Number(localDateMatch[1]);
        const second = Number(localDateMatch[2]);
        const isDayFirst =
          first > 12 ? true : second > 12 ? false : dayFirst;
        const day = isDayFirst ? first : second;
        const month = isDayFirst ? second : first;
        const period = localDateMatch[7]?.toUpperCase();
        let hour = Number(localDateMatch[4] || 0);

        if (period) {
          hour = hour % 12 + (period === "PM" ? 12 : 0);
        }

        const date = new Date(
          Number(localDateMatch[3]),
          month - 1,
          day,
          hour,
          Number(localDateMatch[5] || 0),
          Number(localDateMatch[6] || 0)
        );

        if (
          date.getFullYear() !== Number(localDateMatch[3]) ||
          date.getMonth() !== month - 1 ||
          date.getDate() !== day
        ) {
          return null;
        }

        return date.getTime();
      }

      const timestamp = new Date(value).getTime();
      return Number.isNaN(timestamp) ? null : timestamp;
    };

    return (
      parseDate(bug.reportedAt, false) ??
      parseDate(bug.createdAt, true) ??
      parseDate(bug.updatedAt, false) ??
      0
    );
  };

  const filteredBugs = bugs
    .filter((bug) => {
      const searchText = search.toLowerCase().trim();

      if (!searchText) {
        return true;
      }

      const title = (
        bug.title || ""
      ).toLowerCase();

      const bugId = String(bug.id ?? "").toLowerCase();
      const bugIdSearch = searchText.startsWith("#")
        ? searchText.slice(1)
        : searchText;

      return (
        title.includes(searchText) ||
        (bugIdSearch && bugId.includes(bugIdSearch))
      );
    })
    .filter(
      (bug) =>
        statusFilter === "All" ||
        getBugStatus(bug) === statusFilter
    )
    .filter(
      (bug) =>
        priorityFilter === "All" ||
        bug.priority === priorityFilter
    )
    .filter(
      (bug) =>
        categoryFilter === "All" ||
        bug.category === categoryFilter
    )
    .filter(
      (bug) => {
        if (developerFilter === "All") {
          return true;
        }

        const selectedDeveloper = developers.find(
          (developer) => developer.id === developerFilter
        );

        return (
          selectedDeveloper &&
          bugMatchesDeveloper(bug, selectedDeveloper)
        );
      }
    )
    .slice()
    .sort((a, b) => {
      if (sortBy === "latest") {
        return getBugTimestamp(b) - getBugTimestamp(a);
      }

      if (sortBy === "oldest") {
        return getBugTimestamp(a) - getBugTimestamp(b);
      }

      if (sortBy === "priority-high") {
        const priorityOrder = {
          Critical: 1,
          High: 2,
          Medium: 3,
          Low: 4,
        };

        return (
          (priorityOrder[a.priority] || 4) -
          (priorityOrder[b.priority] || 4)
        );
      }

      if (sortBy === "priority-low") {
        const priorityOrder = {
          Critical: 1,
          High: 2,
          Medium: 3,
          Low: 4,
        };

        return (
          (priorityOrder[b.priority] || 4) -
          (priorityOrder[a.priority] || 4)
        );
      }

      if (sortBy === "status") {
        return (
          BUG_STATUSES.indexOf(getBugStatus(a)) -
          BUG_STATUSES.indexOf(getBugStatus(b))
        );
      }

      return 0;
    });

  // =========================
  // RESET FILTERS
  // =========================

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("All");
    setPriorityFilter("All");
    setCategoryFilter("All");
    setDeveloperFilter("All");
    setSortBy("latest");
  };

  // =========================
  // ACTIVE FILTER CHECK
  // =========================

  const hasActiveFilters =
    search.trim() !== "" ||
    statusFilter !== "All" ||
    priorityFilter !== "All" ||
    categoryFilter !== "All" ||
    developerFilter !== "All" ||
    sortBy !== "latest";

  // =========================
  // RESOLUTION PROGRESS
  // =========================

  const resolvedPercentage =
    total === 0
      ? 0
      : Math.round((resolved / total) * 100);

  // =========================
  // RETURN
  // =========================

  return (
    <div className="ai-dashboard">

      {/* BACKGROUND */}
      <div className="dashboard-bg"></div>

      {/* =========================
          NAVBAR
      ========================= */}

      <header className="ai-navbar">

        <div className="brand-section">

          <div className="brand-icon">
            🐞
          </div>

          <div>
            <h2>AI Bug Tracker</h2>

            <span>
              Intelligent Bug Management
            </span>
          </div>

        </div>

        <div className="nav-right">

          <div className="notification-container">
            <button
              type="button"
              ref={notificationBellRef}
              className="notification-bell"
              aria-label={`Notifications${unreadNotificationCount
                ? `, ${unreadNotificationCount} unread`
                : ""}`}
              aria-expanded={notificationsOpen}
              aria-controls="dashboard-notifications"
              onClick={() =>
                setNotificationsOpen((isOpen) => !isOpen)
              }
            >
              <span aria-hidden="true">🔔</span>
              {unreadNotificationCount > 0 && (
                <span className="notification-count">
                  {unreadNotificationCount > 99
                    ? "99+"
                    : unreadNotificationCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <section
                id="dashboard-notifications"
                className="notification-panel"
                aria-label="Notifications"
                style={notificationPanelPosition || undefined}
              >
                <div className="notification-panel-header">
                  <div>
                    <h2>Notifications</h2>
                    <span>
                      {unreadNotificationCount} unread
                    </span>
                  </div>
                  <button
                    type="button"
                    className="notification-mark-all"
                    onClick={handleMarkAllNotificationsRead}
                    disabled={
                      unreadNotificationCount === 0 ||
                      notificationActionId !== ""
                    }
                  >
                    Mark All as Read
                  </button>
                </div>

                {notificationError && (
                  <p className="notification-error" role="alert">
                    {notificationError}
                  </p>
                )}

                {notificationsLoading ? (
                  <p className="notification-empty">
                    Loading notifications…
                  </p>
                ) : notifications.length === 0 ? (
                  <p className="notification-empty">
                    You have no notifications.
                  </p>
                ) : (
                  <ul className="notification-list">
                    {notifications.map((notification) => {
                      const createdAt = new Date(
                        notification.createdAt
                      );
                      const formattedDate = Number.isNaN(
                        createdAt.getTime()
                      )
                        ? "Date unavailable"
                        : createdAt.toLocaleString();

                      return (
                        <li
                          className={`notification-item ${
                            notification.read
                              ? "is-read"
                              : "is-unread"
                          }`}
                          key={notification.id}
                        >
                          <span className="notification-read-state">
                            {notification.read ? "Read" : "Unread"}
                          </span>
                          <p>{notification.message}</p>
                          <time dateTime={notification.createdAt}>
                            {formattedDate}
                          </time>
                          {!notification.read && (
                            <button
                              type="button"
                              className="notification-mark-read"
                              onClick={() =>
                                handleMarkNotificationRead(
                                  notification.id
                                )
                              }
                              disabled={
                                notificationActionId !== ""
                              }
                            >
                              {notificationActionId ===
                              notification.id
                                ? "Marking…"
                                : "Mark as Read"}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>

          {/* USER INFO */}

          <div className="user-info">

            <div className="user-avatar">
              {userName.charAt(0).toUpperCase()}
            </div>

            <div>
              <strong>{userName}</strong>

              <small>
                {isAdmin
                  ? "Administrator"
                  : isDeveloper
                  ? "Developer"
                  : "User"}
              </small>
            </div>

          </div>

          {/* ADMIN PANEL */}

          <button
            type="button"
            className="reports-nav-btn"
            onClick={onReports}
          >
            Reports
          </button>

          {isAdmin && (
            <button
              type="button"
              className="admin-panel-btn"
              onClick={onAdminUsers}
            >
              👑 Admin Panel
            </button>
          )}

          {/* LOGOUT */}

          <button
            type="button"
            className="logout-modern"
            onClick={onLogout}
          >
            ↪ Logout
          </button>

        </div>

      </header>

      {/* =========================
          MAIN CONTENT
      ========================= */}

      <main className="dashboard-main">

        {/* =========================
            HERO
        ========================= */}

        <section className="dashboard-hero">

          <div className="hero-text">

            <div className="status-online">
              <span></span>
              AI SYSTEM ONLINE
            </div>

            <h1>
              Welcome back,
              <br />
              <span>
                {userName} 👋
              </span>
            </h1>

            <p>
              {isAdmin
                ? "Review system-wide bug trends and developer workload."
                : isDeveloper
                ? "Monitor and resolve the bugs assigned to you."
                : "Track the bugs you have reported and follow their progress."}
            </p>

            <button
              type="button"
              className="hero-report-btn"
              onClick={onReportBug}
            >
              <span>＋</span>
              Report New Bug
            </button>

          </div>

          <div className="hero-visual">

            <div className="ai-orbit">

              <div className="orbit-circle"></div>

              <div className="robot-icon">
                🤖
              </div>

              <div className="orbit-dot dot-one"></div>
              <div className="orbit-dot dot-two"></div>
              <div className="orbit-dot dot-three"></div>

            </div>

          </div>

        </section>

        {bugsLoading ? (
          <div className="dashboard-data-state" role="status">
            <span className="dashboard-state-spinner" aria-hidden="true" />
            Loading your authorized bug analytics…
          </div>
        ) : bugsError ? (
          <div className="dashboard-data-state dashboard-data-error" role="alert">
            <div>
              <strong>Could not load dashboard data</strong>
              <p>{bugsError}</p>
            </div>
            {onRetryBugs && (
              <button type="button" onClick={onRetryBugs}>
                Try Again
              </button>
            )}
          </div>
        ) : (
        <>
        {/* =========================
            STATISTICS
        ========================= */}

        <section className="stats-grid">

          <div className="stat-card">
            <div className="stat-icon purple">
              📋
            </div>

            <div>
              <span>Total Bugs</span>
              <h2>{total}</h2>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon green">
              🟢
            </div>

            <div>
              <span>Open Bugs</span>
              <h2>{open}</h2>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon orange">
              ⏳
            </div>

            <div>
              <span>In Progress</span>
              <h2>{progress}</h2>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon orange">
              🧪
            </div>

            <div>
              <span>Testing</span>
              <h2>{testing}</h2>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon blue">
              ✓
            </div>

            <div>
              <span>Resolved Bugs</span>
              <h2>{resolved}</h2>
            </div>
          </div>

        </section>

        {/* =========================
            ANALYTICS
        ========================= */}

        <section className="analytics-grid">

          <div className="glass-card resolution-card">

            <div className="section-title">

              <div>
                <h2>Resolution Progress</h2>

                <p>
                  Overall bug fixing progress
                </p>
              </div>

              <div className="percentage">
                {resolvedPercentage}%
              </div>

            </div>

            <div className="progress-track">

              <div
                className="progress-value"
                style={{
                  width: `${resolvedPercentage}%`,
                }}
              ></div>

            </div>

            <div className="resolution-info">

              <div>
                <span className="legend green-dot"></span>
                Open
                <strong>{open}</strong>
              </div>

              <div>
                <span className="legend orange-dot"></span>
                In Progress
                <strong>{progress}</strong>
              </div>

              <div>
                <span className="legend testing-dot"></span>
                Testing
                <strong>{testing}</strong>
              </div>

              <div>
                <span className="legend blue-dot"></span>
                Resolved
                <strong>{resolved}</strong>
              </div>

            </div>

          </div>

          <div className="glass-card">

            <div className="section-title">

              <div>
                <h2>Priority Overview</h2>

                <p>
                  Bug severity distribution
                </p>
              </div>

            </div>

            <div className="priority-bars">

              <div className="priority-item">

                <div>
                  <span>Critical</span>
                  <strong>{critical}</strong>
                </div>

                <div className="mini-track">

                  <div
                    className="mini-fill critical-fill"
                    style={{
                      width:
                        total > 0
                          ? `${(critical / total) * 100}%`
                          : "0%",
                    }}
                  ></div>

                </div>

              </div>

              <div className="priority-item">

                <div>
                  <span>High</span>
                  <strong>{high}</strong>
                </div>

                <div className="mini-track">

                  <div
                    className="mini-fill high-fill"
                    style={{
                      width:
                        total > 0
                          ? `${(high / total) * 100}%`
                          : "0%",
                    }}
                  ></div>

                </div>

              </div>

              <div className="priority-item">

                <div>
                  <span>Medium</span>
                  <strong>{medium}</strong>
                </div>

                <div className="mini-track">

                  <div
                    className="mini-fill medium-fill"
                    style={{
                      width:
                        total > 0
                          ? `${(medium / total) * 100}%`
                          : "0%",
                    }}
                  ></div>

                </div>

              </div>

              <div className="priority-item">

                <div>
                  <span>Low</span>
                  <strong>{low}</strong>
                </div>

                <div className="mini-track">

                  <div
                    className="mini-fill low-fill"
                    style={{
                      width:
                        total > 0
                          ? `${(low / total) * 100}%`
                          : "0%",
                    }}
                  ></div>

                </div>

              </div>

            </div>

          </div>

        </section>

        {/* =========================
            CATEGORY
        ========================= */}

        <section className="glass-card category-card">

          <div className="section-title">

            <div>
              <h2>Bug Categories</h2>

              <p>
                Distribution by technical area
              </p>
            </div>

          </div>

          {categoryChartData.length === 0 ? (
            <p className="category-empty">No category data available.</p>
          ) : (
            <div className="category-grid">
              {categoryChartData.map((category) => (
                <div className="category-item" key={category.name}>
                  <div className="category-icon">◈</div>
                  <div>
                    <span>{category.name}</span>
                    <strong>{category.count}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}

        </section>

        {/* =========================
            BUG ANALYTICS
        ========================= */}

        <section className="glass-card chart-section">

          <div className="section-title">

            <div>
              <h2>
                📊 Bug Analytics
              </h2>

              <p>
                Real-time overview of bug status,
                priority and category
              </p>
            </div>

            <div className="analytics-total">
              {bugs.length} Total Bugs
            </div>

          </div>

          <div className="charts-grid">

            <div className="chart-card">

              <h3>📌 Bug Status</h3>

              <ResponsiveContainer
                width="100%"
                height={260}
              >

                <BarChart data={statusChartData}>

                  <CartesianGrid
                    strokeDasharray="3 3"
                  />

                  <XAxis dataKey="name" />

                  <YAxis
                    allowDecimals={false}
                  />

                  <Tooltip />

                  <Bar
                    dataKey="count"
                    fill="#6366f1"
                    radius={[6, 6, 0, 0]}
                  />

                </BarChart>

              </ResponsiveContainer>

            </div>

            <div className="chart-card">

              <h3>
                ⚡ Priority Distribution
              </h3>

              <ResponsiveContainer
                width="100%"
                height={260}
              >

                <PieChart>

                  <Pie
                    data={priorityChartData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={85}
                    label
                  >

                    <Cell fill="#dc2626" />
                    <Cell fill="#ef4444" />
                    <Cell fill="#f59e0b" />
                    <Cell fill="#22c55e" />

                  </Pie>

                  <Tooltip />

                  <Legend />

                </PieChart>

              </ResponsiveContainer>

            </div>

            {categoryChartData.length > 0 && (
            <div className="chart-card">

              <h3>
                🗂️ Bug Categories
              </h3>

              <ResponsiveContainer
                width="100%"
                height={260}
              >

                <BarChart data={categoryChartData}>

                  <CartesianGrid
                    strokeDasharray="3 3"
                  />

                  <XAxis dataKey="name" />

                  <YAxis
                    allowDecimals={false}
                  />

                  <Tooltip />

                  <Bar
                    dataKey="count"
                    fill="#8b5cf6"
                    radius={[6, 6, 0, 0]}
                  />

                </BarChart>

              </ResponsiveContainer>

            </div>
            )}

          </div>

        </section>

        {/* =========================
            DEVELOPER PERFORMANCE
            ADMIN + DEVELOPER ONLY
        ========================= */}

        {isAdmin && (
          <section className="glass-card developer-analytics">

            <div className="section-title">

              <div>

                <h2>
                  👨‍💻 Developer Performance
                </h2>

                <p>
                  Developer-wise bug handling and
                  resolution performance
                </p>

              </div>

              <div className="analytics-total">
                {developers.length} Developers
              </div>

            </div>

            {developerStats.length === 0 ? (

              <div className="developer-empty">

                <div className="developer-empty-icon">
                  👨‍💻
                </div>

                <h3>
                  No Developer Data
                </h3>

                <p>
                  Developer statistics will appear
                  when bugs are assigned.
                </p>

              </div>

            ) : (

              <div className="developer-grid">

                {developerStats.map(
                  (developer) => (

                    <div
                      className="developer-card"
                      key={developer.name}
                    >

                      <div className="developer-header">

                        <div className="developer-avatar">
                          {developer.name
                            .charAt(0)
                            .toUpperCase()}
                        </div>

                        <div className="developer-name">

                          <h3>
                            {developer.name}
                          </h3>

                          <span>
                            Developer
                          </span>

                        </div>

                        <div className="developer-total">

                          {developer.total}

                          <small>
                            Bugs
                          </small>

                        </div>

                      </div>

                      <div className="developer-progress">

                        <div className="developer-progress-label">

                          <span>
                            Resolved Rate
                          </span>

                          <strong>
                            {developer.resolvedPercentage}%
                          </strong>

                        </div>

                        <div className="developer-track">

                          <div
                            className="developer-fill"
                            style={{
                              width: `${developer.resolvedPercentage}%`,
                            }}
                          ></div>

                        </div>

                      </div>

                      <div className="developer-stats">

                        <div className="developer-stat open">
                          <span>Open</span>

                          <strong>
                            {developer.open}
                          </strong>
                        </div>

                        <div className="developer-stat progress">
                          <span>Progress</span>

                          <strong>
                            {developer.progress}
                          </strong>
                        </div>

                        <div className="developer-stat progress">
                          <span>Testing</span>

                          <strong>
                            {developer.testing}
                          </strong>
                        </div>

                        <div className="developer-stat fixed">
                          <span>Resolved</span>

                          <strong>
                            {developer.resolved}
                          </strong>
                        </div>

                        <div className="developer-stat high">
                          <span>High</span>

                          <strong>
                            {developer.high}
                          </strong>
                        </div>

                      </div>

                    </div>

                  )
                )}

              </div>

            )}

          </section>
        )}

        {/* =========================
            ADVANCED SEARCH & FILTER
        ========================= */}

        <section className="glass-card filter-card">

          <div className="section-title">

            <div>

              <h2>
                🔎 Find Bugs
              </h2>

              <p>
                Search, filter and sort your
                reported bugs
              </p>

            </div>

            <button
              type="button"
              className="reset-btn"
              onClick={resetFilters}
            >
              ↻ Clear Filters
            </button>

          </div>

          <div className="search-wrapper">

            <span>⌕</span>

            <input
              type="text"
              aria-label="Search bugs by title or ID"
              placeholder="Search bugs by title or ID..."
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
            />

          </div>

          <div className="filter-row">

            <div className="filter-box">

              <label htmlFor="dashboard-status-filter">Status</label>

              <select
                id="dashboard-status-filter"
                aria-label="Filter bugs by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value)
                }
              >

                <option value="All">
                  All Status
                </option>

                {BUG_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}

              </select>

            </div>

            <div className="filter-box">

              <label htmlFor="dashboard-priority-filter">Priority</label>

              <select
                id="dashboard-priority-filter"
                aria-label="Filter bugs by priority"
                value={priorityFilter}
                onChange={(e) =>
                  setPriorityFilter(e.target.value)
                }
              >

                <option value="All">
                  All Priority
                </option>

                <option value="Critical">
                  Critical
                </option>

                <option value="High">
                  High
                </option>

                <option value="Medium">
                  Medium
                </option>

                <option value="Low">
                  Low
                </option>

              </select>

            </div>

            <div className="filter-box">

              <label htmlFor="dashboard-category-filter">Category</label>

              <select
                id="dashboard-category-filter"
                aria-label="Filter bugs by category"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value)
                }
              >

                <option value="All">
                  All Categories
                </option>

                {categoryChartData.map((category) => (
                  <option key={category.name} value={category.name}>
                    {category.name}
                  </option>
                ))}

              </select>

            </div>

            <div className="filter-box">

              <label htmlFor="dashboard-developer-filter">Developer</label>

              <select
                id="dashboard-developer-filter"
                aria-label="Filter bugs by developer"
                value={developerFilter}
                onChange={(e) =>
                  setDeveloperFilter(e.target.value)
                }
              >

                <option value="All">
                  All Developers
                </option>

                {developers.map(
                  (developer) => (
                    <option
                      key={developer.id}
                      value={developer.id}
                    >
                      {developer.name}
                    </option>
                  )
                )}

              </select>

            </div>

            <div className="filter-box">

              <label htmlFor="dashboard-sort">Sort By</label>

              <select
                id="dashboard-sort"
                aria-label="Sort bugs"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value)
                }
              >

                <option value="latest">
                  Newest First
                </option>

                <option value="oldest">
                  Oldest First
                </option>

                <option value="priority-high">
                  Priority (High to Low)
                </option>

                <option value="priority-low">
                  Priority (Low to High)
                </option>

                <option value="status">
                  Status (Open to Resolved)
                </option>

              </select>

            </div>

          </div>

          <div className="filter-summary">

            <span>
              🔍 Showing{" "}
              <strong>
                {filteredBugs.length}
              </strong>{" "}
              of{" "}
              <strong>
                {bugs.length}
              </strong>{" "}
              bugs
            </span>

            {hasActiveFilters && (
              <span className="active-filter-text">
                Active filters applied
              </span>
            )}

          </div>

        </section>

        {/* =========================
            RECENT BUGS
        ========================= */}

        <section className="glass-card bugs-section">

          <div className="section-title">

            <div>

              <h2>
                📋 Recent Bugs
              </h2>

              <p>
                Showing {filteredBugs.length} matching bugs
              </p>

            </div>

            <button
              type="button"
              className="small-report-btn"
              onClick={onReportBug}
            >
              ＋ Report Bug
            </button>

          </div>

          {bugs.length === 0 ? (

            <div className="empty-dashboard">

              <div>🎉</div>

              <h3>
                {isDeveloper
                  ? "No Bugs Assigned"
                  : isAdmin
                  ? "No Bugs in the System"
                  : "No Bugs Reported Yet"}
              </h3>

              <p>
                {isDeveloper
                  ? "Assigned bugs will appear here."
                  : isAdmin
                  ? "System bug activity will appear here."
                  : "Your bug tracking dashboard is clean!"}
              </p>

              <button
                type="button"
                onClick={onReportBug}
                className="hero-report-btn"
              >
                ＋ Report Your First Bug
              </button>

            </div>

          ) : filteredBugs.length === 0 ? (

            <div className="empty-dashboard">

              <div>🔍</div>

              <h3>
                No Matching Bugs
              </h3>

              <p>
                Try changing your search or filters.
              </p>

              <button
                type="button"
                className="reset-btn"
                onClick={resetFilters}
              >
                ↻ Clear Filters
              </button>

            </div>

          ) : (

            <>
            <div className="recent-bugs-table-wrap">
              <table className="recent-bugs-table">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">ID</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Status</th>
                    <th scope="col">Assignee</th>
                    <th scope="col">Date</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBugs.map((bug) => {
                    const timestamp = getBugTimestamp(bug);
                    const assignee =
                      bug.developerName ||
                      bug.developerEmail ||
                      bug.developer ||
                      "Unassigned";

                    return (
                      <tr key={bug.id}>
                        <td className="recent-bug-title">{bug.title || "Untitled bug"}</td>
                        <td>#{bug.id ?? "—"}</td>
                        <td>
                          <span className={`priority-pill priority-pill-${String(bug.priority || "unknown").toLowerCase()}`}>
                            {bug.priority || "Not set"}
                          </span>
                        </td>
                        <td>
                          <span className={getStatusClass(
                            getBugStatus(bug),
                            "tag"
                          )}>
                            {getBugStatus(bug)}
                          </span>
                        </td>
                        <td>{assignee}</td>
                        <td>
                          {timestamp
                            ? new Date(timestamp).toLocaleDateString()
                            : "—"}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="table-view-btn"
                            onClick={() => onViewBug(bug)}
                            aria-label={`View details for ${bug.title || "bug"}`}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="recent-bugs-mobile-list">
              {filteredBugs.map((bug) => {
                const timestamp = getBugTimestamp(bug);
                const assignee =
                  bug.developerName ||
                  bug.developerEmail ||
                  bug.developer ||
                  "Unassigned";

                return (
                  <article className="recent-bug-mobile-card" key={`mobile-${bug.id}`}>
                    <div className="recent-bug-mobile-title">
                      <span>Bug Title</span>
                      <strong>{bug.title || "Untitled bug"}</strong>
                    </div>

                    <dl className="recent-bug-mobile-details">
                      <div>
                        <dt>Bug ID</dt>
                        <dd>#{bug.id ?? "—"}</dd>
                      </div>
                      <div>
                        <dt>Priority</dt>
                        <dd>
                          <span className={`priority-pill priority-pill-${String(bug.priority || "unknown").toLowerCase()}`}>
                            {bug.priority || "Not set"}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>
                          <span className={getStatusClass(
                            getBugStatus(bug),
                            "tag"
                          )}>
                            {getBugStatus(bug)}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt>Assignee</dt>
                        <dd>{assignee}</dd>
                      </div>
                      <div>
                        <dt>Date</dt>
                        <dd>
                          {timestamp
                            ? new Date(timestamp).toLocaleDateString()
                            : "—"}
                        </dd>
                      </div>
                    </dl>

                    <button
                      type="button"
                      className="table-view-btn recent-bug-mobile-view"
                      onClick={() => onViewBug(bug)}
                      aria-label={`View details for ${bug.title || "bug"}`}
                    >
                      View
                    </button>
                  </article>
                );
              })}
            </div>
            </>

          )}

        </section>
        </>
        )}

      </main>

      {/* =========================
          FOOTER
      ========================= */}

      <footer className="dashboard-footer">

        <span>
          🤖 AI Bug Tracking System
        </span>

        <span>
          AI-powered • Secure • Smart
        </span>

      </footer>

    </div>
  );
}

export default Dashboard;