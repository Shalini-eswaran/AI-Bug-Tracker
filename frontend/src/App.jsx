import { useState, useEffect } from "react";
import axios from "axios";
import "./App.css";

import Dashboard from "./Dashboard";
import ReportBug from "./ReportBug";
import BugDetails from "./BugDetails";
import Register from "./Register";
import AdminUsers from "./AdminUsers";
import Reports from "./Reports";
import API_URL from "./api";

function App() {
  // =====================================================
  // LOGIN STATES
  // =====================================================

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // =====================================================
  // LOGIN STATUS
  // =====================================================

  const [loggedIn, setLoggedIn] = useState(() => {
    const savedLogin = localStorage.getItem("loggedIn");
    const token = localStorage.getItem("token");

    return savedLogin === "true" && !!token;
  });

  // =====================================================
  // PAGE STATES
  // =====================================================

  const [showReportBug, setShowReportBug] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const [showRegister, setShowRegister] = useState(false);

  const [bugs, setBugs] = useState([]);
  const [bugsLoading, setBugsLoading] = useState(
    () => Boolean(localStorage.getItem("token"))
  );
  const [bugsError, setBugsError] = useState("");
  const [bugsRefreshKey, setBugsRefreshKey] = useState(0);

  const [selectedBug, setSelectedBug] = useState(null);
  const [showAdminUsers, setShowAdminUsers] = useState(false);

  // =====================================================
  // CURRENT USER
  // =====================================================

  const [currentUser, setCurrentUser] = useState(() => ({
    id: localStorage.getItem("userId") || "",
    name: localStorage.getItem("userName") || "",
    email: localStorage.getItem("userEmail") || "",
    role: localStorage.getItem("userRole") || "user",
  }));

  // =====================================================
  // LOADING
  // =====================================================

  const [loading, setLoading] = useState(false);

  // =====================================================
  // GLOBAL JWT ERROR HANDLER
  // =====================================================

  useEffect(() => {
    const responseInterceptor = axios.interceptors.response.use(
      (response) => {
        return response;
      },

      (error) => {
        const status = error.response?.status;

        if (
          status === 401 ||
          (
            status === 403 &&
            error.response?.data?.message ===
              "Invalid or expired token."
          )
        ) {
          console.log(
            "⚠️ JWT expired or invalid. Logging out..."
          );

          localStorage.removeItem("token");
          localStorage.removeItem("loggedIn");
          localStorage.removeItem("userName");
          localStorage.removeItem("userEmail");
          localStorage.removeItem("userRole");
          localStorage.removeItem("userId");

          delete axios.defaults.headers.common["Authorization"];

          setLoggedIn(false);

          setCurrentUser({
            id: "",
            name: "",
            email: "",
            role: "user",
          });

          setBugs([]);
          setSelectedBug(null);
          setShowReportBug(false);
          setShowReports(false);
          setShowRegister(false);
        }

        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(responseInterceptor);
    };
  }, []);

  // =====================================================
  // VERIFY JWT SESSION AFTER PAGE REFRESH
  // =====================================================

  useEffect(() => {
    const verifySession = async () => {
      const token = localStorage.getItem("token");

      if (!token) {
        setLoggedIn(false);
        return;
      }

      try {
        axios.defaults.headers.common["Authorization"] =
          `Bearer ${token}`;

        const response = await axios.get(
          `${API_URL}/auth/me`
        );

        console.log(
          "🔐 JWT session verified:",
          response.data
        );

        if (response.data.user) {
          const user = response.data.user;

          // Save user information
          localStorage.setItem(
            "userName",
            user.name || ""
          );

          localStorage.setItem(
            "userEmail",
            user.email || ""
          );

          localStorage.setItem(
            "userRole",
            user.role || "user"
          );
          localStorage.setItem(
            "userId",
            String(user.id || "")
          );

          localStorage.setItem(
            "loggedIn",
            "true"
          );

          // Update current user
          setCurrentUser({
            id: user.id || "",
            name: user.name || "",
            email: user.email || "",
            role: user.role || "user",
          });

          setLoggedIn(true);

          console.log(
            "👤 Current User:",
            user.name
          );

          console.log(
            "📧 Email:",
            user.email
          );

          console.log(
            "🔐 Role:",
            user.role
          );
        }
      } catch (error) {
        console.error(
          "❌ JWT session verification failed:",
          error.response?.data?.message ||
            error.message
        );

        // Clear invalid session
        localStorage.removeItem("token");
        localStorage.removeItem("loggedIn");
        localStorage.removeItem("userName");
        localStorage.removeItem("userEmail");
        localStorage.removeItem("userRole");
        localStorage.removeItem("userId");

        delete axios.defaults.headers.common[
          "Authorization"
        ];

        setLoggedIn(false);

        setCurrentUser({
          id: "",
          name: "",
          email: "",
          role: "user",
        });
      }
    };

    verifySession();
  }, []);

  // =====================================================
  // FETCH BUGS
  // =====================================================

  useEffect(() => {
    const fetchBugs = async () => {
      // Do not call protected API before login
      if (!loggedIn) {
        setBugsLoading(false);
        return;
      }

      const token = localStorage.getItem("token");

      if (!token) {
        console.log("⚠️ JWT token not found.");
        setBugsError("Your session token is missing. Please sign in again.");
        setBugsLoading(false);
        return;
      }

      try {
        setBugsLoading(true);
        setBugsError("");

        // Attach JWT token
        axios.defaults.headers.common["Authorization"] =
          `Bearer ${token}`;

        const response = await axios.get(
          `${API_URL}/bugs`
        );

        if (!Array.isArray(response.data)) {
          throw new Error("Unexpected bugs response from the server.");
        }

        console.log(
          "✅ Bugs fetched:",
          response.data
        );

        setBugs(response.data);
      } catch (error) {
        console.error(
          "❌ Fetch Bugs Error:",
          error.response?.data?.message ||
            error.message
        );
        setBugsError(
          error.response?.data?.message ||
            error.message ||
            "Unable to load bugs."
        );

        // Token invalid or expired
        if (
          error.response?.status === 401 ||
          (
            error.response?.status === 403 &&
            error.response?.data?.message ===
              "Invalid or expired token."
          )
        ) {
          console.log(
            "⚠️ JWT authentication failed."
          );

          localStorage.removeItem("loggedIn");
          localStorage.removeItem("userEmail");
          localStorage.removeItem("userName");
          localStorage.removeItem("userRole");
          localStorage.removeItem("userId");
          localStorage.removeItem("token");

          delete axios.defaults.headers.common[
            "Authorization"
          ];

          setLoggedIn(false);

          setCurrentUser({
            id: "",
            name: "",
            email: "",
            role: "user",
          });
        }
      } finally {
        setBugsLoading(false);
      }
    };

    fetchBugs();
  }, [loggedIn, bugsRefreshKey]);

  // =====================================================
  // LOGIN
  // =====================================================

  const handleLogin = async () => {
    // Empty email validation
    if (email.trim() === "") {
      alert("⚠️ Please enter your email.");
      return;
    }

    // Empty password validation
    if (password.trim() === "") {
      alert("⚠️ Please enter your password.");
      return;
    }

    try {
      setLoading(true);

      console.log("🔐 Trying login...");
      console.log("Email:", email);

      const response = await axios.post(
        `${API_URL}/login`,
        {
          email: email.trim(),
          password: password,
        }
      );

      console.log(
        "✅ Login Response:",
        response.data
      );

      // =================================================
      // SAVE JWT TOKEN
      // =================================================

      if (response.data.token) {
        localStorage.setItem(
          "token",
          response.data.token
        );

        // Set Authorization header globally
        axios.defaults.headers.common[
          "Authorization"
        ] = `Bearer ${response.data.token}`;

        console.log(
          "🔑 JWT token saved successfully"
        );
      } else {
        console.error(
          "❌ JWT token was not received from backend."
        );

        alert(
          "❌ Login failed because authentication token was not received."
        );

        return;
      }

      // =================================================
      // SAVE LOGIN STATUS
      // =================================================

      localStorage.setItem(
        "loggedIn",
        "true"
      );

      // =================================================
      // SAVE USER INFORMATION
      // =================================================

      if (response.data.user) {
        const user = response.data.user;

        localStorage.setItem(
          "userEmail",
          user.email || ""
        );

        localStorage.setItem(
          "userName",
          user.name || ""
        );

        localStorage.setItem(
          "userRole",
          user.role || "user"
        );
        localStorage.setItem(
          "userId",
          String(user.id || "")
        );

        setCurrentUser({
          id: user.id || "",
          name: user.name || "",
          email: user.email || "",
          role: user.role || "user",
        });

        console.log(
          "👤 Logged in user:",
          user.name
        );

        console.log(
          "📧 User email:",
          user.email
        );

        console.log(
          "🔐 User role:",
          user.role
        );
      }

      // =================================================
      // LOGIN SUCCESS
      // =================================================

      setLoggedIn(true);

      // Clear login fields
      setEmail("");
      setPassword("");
      setShowPassword(false);

      // Reset pages
      setShowReportBug(false);
      setShowReports(false);
      setSelectedBug(null);
      setShowRegister(false);

      alert("✅ Login successful!");
    } catch (error) {
      console.error(
        "❌ Login Error:",
        error
      );

      if (error.response) {
        alert(
          "❌ " +
            (
              error.response.data.message ||
              "Login failed."
            )
        );
      } else {
        alert(
          "❌ Cannot connect to backend.\n\n" +
            "Make sure server.js is running on port 5000."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // LOGOUT
  // =====================================================

  const handleLogout = () => {
    console.log("🚪 Logging out...");

    // Remove login information
    localStorage.removeItem("loggedIn");
    localStorage.removeItem("userEmail");
    localStorage.removeItem("userName");
    localStorage.removeItem("userRole");
    localStorage.removeItem("userId");

    // Remove JWT token
    localStorage.removeItem("token");

    // Remove JWT from Axios
    delete axios.defaults.headers.common[
      "Authorization"
    ];

    setLoggedIn(false);

    setShowReportBug(false);
    setShowReports(false);
    setSelectedBug(null);
    setShowRegister(false);

    setEmail("");
    setPassword("");
    setShowPassword(false);

    setCurrentUser({
      id: "",
      name: "",
      email: "",
      role: "user",
    });

    setBugs([]);

    console.log(
      "✅ Logged out successfully"
    );
  };

  // =====================================================
  // OPEN REGISTER PAGE
  // =====================================================

  const handleOpenRegister = () => {
    console.log(
      "📝 Opening Register Page..."
    );

    setShowRegister(true);
    setShowReportBug(false);
    setSelectedBug(null);
  };

  // =====================================================
  // BACK TO LOGIN
  // =====================================================

  const handleBackToLogin = () => {
    console.log(
      "⬅️ Returning to Login..."
    );

    setShowRegister(false);

    setEmail("");
    setPassword("");
    setShowPassword(false);
  };

  // =====================================================
  // OPEN REPORT BUG
  // =====================================================

  const handleReportBug = () => {
    setSelectedBug(null);
    setShowReports(false);
    setShowReportBug(true);
  };

  const handleOpenReports = () => {
    setShowReportBug(false);
    setSelectedBug(null);
    setShowAdminUsers(false);
    setShowReports(true);
  };

  // =====================================================
  // BACK FROM REPORT BUG
  // =====================================================

  const handleBackFromReportBug = () => {
    setShowReportBug(false);
  };

  const handleBackFromReports = () => {
    setShowReports(false);
  };

  // =====================================================
  // VIEW BUG DETAILS
  // =====================================================

  const handleViewBug = (bug) => {
    console.log(
      "👁️ Selected Bug:",
      bug
    );

    setShowReportBug(false);
    setSelectedBug(bug);
  };

  // =====================================================
  // BACK FROM BUG DETAILS
  // =====================================================

  const handleBackFromBugDetails = () => {
    setSelectedBug(null);
  };

  // =====================================================
  // UPDATE BUG
  // =====================================================

  const handleUpdateBug = async (updatedBug) => {
    try {
      console.log(
        "✏️ Updating bug:",
        updatedBug
      );

      const response = await axios.put(
        `${API_URL}/bugs/${updatedBug.id}`,
        updatedBug
      );

      console.log(
        "✅ Backend update response:",
        response.data
      );

      const finalBug =
        response.data.bug || updatedBug;

      // Update bug in dashboard
      setBugs((previousBugs) => {
        return previousBugs.map((bug) => {
          if (String(bug.id) === String(finalBug.id)) {
            return finalBug;
          }

          return bug;
        });
      });

      // Update selected bug
      setSelectedBug(finalBug);

      alert(
        "✅ Bug updated successfully"
      );
      return finalBug;
    } catch (error) {
      console.error(
        "❌ Update Bug Error:",
        error
      );

      throw error;
    }
  };

  // =====================================================
  // DELETE BUG
  // =====================================================

  const handleDeleteBug = async (bugId) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this bug?"
    );

    if (!confirmDelete) {
      return;
    }

    try {
      console.log(
        "🗑️ Deleting bug:",
        bugId
      );

      await axios.delete(
        `${API_URL}/bugs/${bugId}`
      );

      // Remove bug from state
      setBugs((previousBugs) => {
        return previousBugs.filter(
          (bug) => bug.id !== bugId
        );
      });

      // Close details page
      setSelectedBug(null);

      alert(
        "🗑️ Bug deleted successfully"
      );
    } catch (error) {
      console.error(
        "❌ Delete Bug Error:",
        error
      );

      alert(
        "❌ Failed to delete bug from backend."
      );
    }
  };

  // =====================================================
  // REGISTER PAGE
  // =====================================================

  if (!loggedIn && showRegister) {
    return (
      <Register
        onBackToLogin={handleBackToLogin}
      />
    );
  }

  // =====================================================
  // REPORT BUG PAGE
  // =====================================================

  if (loggedIn && showReportBug) {
    return (
      <ReportBug
        bugs={bugs}
        setBugs={setBugs}
        currentUser={currentUser}
        onBack={handleBackFromReportBug}
      />
    );
  }

  if (loggedIn && showReports) {
    return (
      <Reports
        bugs={bugs}
        currentUser={currentUser}
        bugsLoading={bugsLoading}
        bugsError={bugsError}
        onRetryBugs={() => setBugsRefreshKey((key) => key + 1)}
        onBack={handleBackFromReports}
        onLogout={handleLogout}
      />
    );
  }

  // =====================================================
  // BUG DETAILS PAGE
  // =====================================================

  if (loggedIn && selectedBug) {
    return (
      <BugDetails
        bug={selectedBug}
        currentUser={currentUser}
        onBack={handleBackFromBugDetails}
        onUpdateBug={handleUpdateBug}
        onDeleteBug={handleDeleteBug}
      />
    );
  }


  if (loggedIn && showAdminUsers) {
  return (
    <AdminUsers
      onBack={() => setShowAdminUsers(false)}
    />
  );
}


  // =====================================================
  // DASHBOARD PAGE
  // =====================================================

  if (loggedIn) {
    return (
      <Dashboard
        bugs={bugs}
        currentUser={currentUser}
        bugsLoading={bugsLoading}
        bugsError={bugsError}
        onRetryBugs={() => setBugsRefreshKey((key) => key + 1)}
        onReportBug={handleReportBug}
        onLogout={handleLogout}
        onViewBug={handleViewBug}
        onAdminUsers={() => setShowAdminUsers(true)}
        onReports={handleOpenReports}

      />
    );
  }

  // =====================================================
  // LOGIN PAGE
  // =====================================================

  return (
    <div className="login-page">

      <div className="login-card">

        {/* LOGIN ICON */}

        <div className="login-icon">
          🐞
        </div>

        {/* TITLE */}

        <h1>
          AI Bug Tracking System
        </h1>

        <p className="login-subtitle">
          Smart Bug Management with AI
        </p>

        {/* LOGIN FORM */}

        <div className="login-form">

          {/* EMAIL */}

          <div className="form-row">

            <label>
              Email Address
            </label>

            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleLogin();
                }
              }}
            />

          </div>

          {/* PASSWORD */}

          <div className="form-row">

            <label>
              Password
            </label>

            <div className="password-box">

              <input
                type={
                  showPassword
                    ? "text"
                    : "password"
                }
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleLogin();
                  }
                }}
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => {
                  setShowPassword(
                    !showPassword
                  );
                }}
              >
                {showPassword
                  ? "🙈"
                  : "👁️"}
              </button>

            </div>

          </div>

          {/* LOGIN BUTTON */}

          <button
            type="button"
            className="login-btn"
            onClick={handleLogin}
            disabled={loading}
          >
            {loading
              ? "Logging in..."
              : "🔐 Login →"}
          </button>

          <br />

          {/* REGISTER BUTTON */}

          <button
            type="button"
            className="register-link"
            onClick={handleOpenRegister}
          >
            📝 Create New Account
          </button>

        </div>

        {/* FOOTER */}

        <p className="login-footer">
          AI-powered • Secure • Smart Bug Management
        </p>

      </div>

    </div>
  );
}

export default App;