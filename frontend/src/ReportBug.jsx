import { useMemo, useState } from "react";
import axios from "axios";
import "./ReportBug.css";
import {
  BUG_STATUSES,
  canUserChangeBugStatus,
  getBugStatus,
  getStatusClass,
} from "./bugStatus";
import API_URL from "./api";

function ReportBug({ bugs = [], setBugs, currentUser, onBack }) {
  // =========================
  // USER
  // =========================

  // =========================
  // FORM STATES
  // =========================
  const [activePage, setActivePage] = useState("report");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [category, setCategory] = useState("UI");

  // =========================
  // AI STATES
  // =========================
  const [aiResult, setAiResult] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [duplicateResult, setDuplicateResult] = useState(null);
  const [duplicateLoading, setDuplicateLoading] = useState(false);

  // Used to know whether a NEW AI analysis was performed
  // before saving the bug.
  const [isNewAnalysis, setIsNewAnalysis] = useState(false);

  // =========================
  // EDIT
  // =========================
  const [editingBugId, setEditingBugId] = useState(null);

  // =========================
  // HISTORY CONTROLS
  // =========================
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  // =========================
  // CLEAR FORM
  // =========================
  const clearForm = () => {
    setTitle("");
    setDescription("");
    setPriority("Medium");
    setCategory("UI");

    setAiResult(null);
    setDuplicateResult(null);
    setEditingBugId(null);
    setIsNewAnalysis(false);
  };

  // =========================
  // ANALYZE BUG
  // =========================
  const analyzeBug = async () => {
    if (!title.trim() || !description.trim()) {
      alert("Please enter bug title and description first.");
      return;
    }

    try {
      setAiLoading(true);
      setDuplicateLoading(true);

      // ---------------------------------
      // AI ANALYSIS
      // ---------------------------------
      const aiResponse = await axios.post(
        `${API_URL}/analyze-bug`,
        {
          title: title.trim(),
          description: description.trim(),
        }
      );

      const result = aiResponse.data;

      setAiResult(result);

      // This means a new AI analysis was created.
      setIsNewAnalysis(true);

      // ---------------------------------
      // AUTO CATEGORY
      // ---------------------------------
      if (
        result.category === "UI" ||
        result.category === "Backend" ||
        result.category === "API" ||
        result.category === "Database"
      ) {
        setCategory(result.category);
      }

      // ---------------------------------
      // AUTO PRIORITY
      // ---------------------------------
      if (
        result.priority === "High" ||
        result.priority === "Medium" ||
        result.priority === "Low"
      ) {
        setPriority(result.priority);
      }

      // ---------------------------------
      // DUPLICATE CHECK
      // ---------------------------------
      try {
        const duplicateResponse = await axios.post(
          `${API_URL}/check-duplicate-bug`,
          {
            title: title.trim(),
            description: description.trim(),
          }
        );

        setDuplicateResult(duplicateResponse.data);
      } catch (duplicateError) {
        console.error("Duplicate check failed:", duplicateError);
        setDuplicateResult(null);
      }
    } catch (error) {
      console.error("AI analysis failed:", error);

      alert(
        error.response?.data?.message ||
          "Unable to analyze bug. Please check whether the backend is running."
      );

      setAiResult(null);
    } finally {
      setAiLoading(false);
      setDuplicateLoading(false);
    }
  };

  // =========================
  // SUBMIT BUG
  // =========================
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!title.trim()) {
      alert("Please enter bug title.");
      return;
    }

    if (!description.trim()) {
      alert("Please enter bug description.");
      return;
    }

    try {
      // ======================================
      // FIND EXISTING BUG WHEN EDITING
      // ======================================
      const existingBug = bugs.find(
        (bug) => String(bug.id) === String(editingBugId)
      );

      const previousHistory = Array.isArray(
        existingBug?.aiAnalysisHistory
      )
        ? existingBug.aiAnalysisHistory
        : [];

      // ======================================
      // CREATE AI HISTORY
      // ======================================
      let aiAnalysisHistory = previousHistory;

      // Only add the result when a fresh analysis
      // was actually performed.
      if (isNewAnalysis && aiResult) {
        aiAnalysisHistory = [
          ...previousHistory,
          {
            ...aiResult,
            analyzedAt:
              aiResult.analyzedAt || new Date().toISOString(),
          },
        ];
      }

      // ======================================
      // BUG DATA
      // ======================================
      const bugData = {
        title: title.trim(),
        description: description.trim(),

        priority,
        category,

        reporter:
          currentUser?.name ||
          currentUser?.email ||
          "Unknown User",

        reporterEmail: currentUser?.email || "",

        createdAt:
          existingBug?.createdAt || new Date().toISOString(),

        updatedAt: new Date().toISOString(),

        // Latest AI result
        aiResult: aiResult || existingBug?.aiResult || null,

        // NEW: complete AI analysis history
        aiAnalysisHistory,
      };

      // ======================================
      // UPDATE EXISTING BUG
      // ======================================
      if (editingBugId) {
        const response = await axios.put(
          `${API_URL}/bugs/${editingBugId}`,
          bugData
        );

        const updatedBug =
          response.data.bug || response.data;

        setBugs((prevBugs) =>
          prevBugs.map((bug) =>
            String(bug.id) === String(editingBugId)
              ? updatedBug
              : bug
          )
        );

        alert("Bug updated successfully.");

        clearForm();
        setActivePage("history");
      }

      // ======================================
      // CREATE NEW BUG
      // ======================================
      else {
        const response = await axios.post(
          `${API_URL}/bugs`,
          bugData
        );

        const newBug =
          response.data.bug || response.data;

        setBugs((prevBugs) => [...prevBugs, newBug]);

        alert("Bug reported successfully.");

        clearForm();
        setActivePage("history");
      }
    } catch (error) {
      console.error("Save bug error:", error);

      alert(
        error.response?.data?.message ||
          "Unable to save bug. Please try again."
      );
    }
  };

  // =========================
  // EDIT BUG
  // =========================
  const editBug = (bug) => {
    setTitle(bug.title || "");
    setDescription(bug.description || "");
    setPriority(bug.priority || "Medium");
    setCategory(bug.category || "UI");

    setAiResult(bug.aiResult || null);
    setDuplicateResult(null);

    setEditingBugId(bug.id);

    // Important:
    // Existing AI result should NOT be added
    // to history again unless user analyzes again.
    setIsNewAnalysis(false);

    setActivePage("report");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  // =========================
  // DELETE BUG
  // =========================
  const deleteBug = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this bug?"
    );

    if (!confirmed) {
      return;
    }

    try {
      await axios.delete(`${API_URL}/bugs/${id}`);

      setBugs((prevBugs) =>
        prevBugs.filter(
          (bug) => String(bug.id) !== String(id)
        )
      );

      alert("Bug deleted successfully.");
    } catch (error) {
      console.error("Delete bug error:", error);

      alert(
        error.response?.data?.message ||
          "Unable to delete bug."
      );
    }
  };

  // =========================
  // CHANGE STATUS
  // =========================
  const changeStatus = async (bug) => {
    const nextStatus = bug.status;
    if (!BUG_STATUSES.includes(nextStatus)) {
      return;
    }

    try {
      const updatedBug = {
        ...bug,
        status: nextStatus,
      };

      const response = await axios.put(
        `${API_URL}/bugs/${bug.id}`,
        updatedBug
      );

      const savedBug = response.data.bug || response.data;
      setBugs((prevBugs) =>
        prevBugs.map((item) =>
          String(item.id) === String(bug.id)
            ? savedBug
            : item
        )
      );
    } catch (error) {
      console.error("Status update error:", error);

      alert(
        error.response?.data?.message ||
          "Unable to update bug status."
      );
    }
  };

  // =========================
  // FILTER + SEARCH + SORT
  // =========================
  const displayedBugs = useMemo(() => {
    let result = [...bugs];

    // SEARCH
    if (search.trim()) {
      const searchText = search.toLowerCase();

      result = result.filter((bug) => {
        return (
          bug.title?.toLowerCase().includes(searchText) ||
          bug.description
            ?.toLowerCase()
            .includes(searchText) ||
          bug.category
            ?.toLowerCase()
            .includes(searchText) ||
          bug.priority
            ?.toLowerCase()
            .includes(searchText) ||
          bug.developer
            ?.toLowerCase()
            .includes(searchText) ||
          bug.reporter
            ?.toLowerCase()
            .includes(searchText)
        );
      });
    }

    // STATUS FILTER
    if (filterStatus !== "All") {
      result = result.filter(
        (bug) => getBugStatus(bug) === filterStatus
      );
    }

    // SORT
    if (sortBy === "newest") {
      result.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );
    }

    if (sortBy === "oldest") {
      result.sort(
        (a, b) =>
          new Date(a.createdAt || 0) -
          new Date(b.createdAt || 0)
      );
    }

    if (sortBy === "priority") {
      const priorityOrder = {
        High: 1,
        Medium: 2,
        Low: 3,
      };

      result.sort(
        (a, b) =>
          (priorityOrder[a.priority] || 4) -
          (priorityOrder[b.priority] || 4)
      );
    }

    return result;
  }, [bugs, search, filterStatus, sortBy]);

  // =========================
  // STATS
  // =========================
  const totalBugs = bugs.length;

  const openBugs = bugs.filter(
    (bug) => getBugStatus(bug) === "Open"
  ).length;

  const progressBugs = bugs.filter(
    (bug) => getBugStatus(bug) === "In Progress"
  ).length;

  const testingBugs = bugs.filter(
    (bug) => getBugStatus(bug) === "Testing"
  ).length;

  const resolvedBugs = bugs.filter(
    (bug) => getBugStatus(bug) === "Resolved"
  ).length;

  const analyzedBugs = bugs.filter(
    (bug) =>
      bug.aiResult ||
      (Array.isArray(bug.aiAnalysisHistory) &&
        bug.aiAnalysisHistory.length > 0)
  ).length;

  // =========================
  // CLASS HELPERS
  // =========================
  const getPriorityClass = (value) => {
    if (value === "High") return "priority-high";
    if (value === "Medium") return "priority-medium";
    if (value === "Low") return "priority-low";

    return "";
  };

  const getSeverityClass = (value) => {
    if (
      value === "Critical" ||
      value === "High"
    ) {
      return "severity-high";
    }

    if (
      value === "Moderate" ||
      value === "Medium"
    ) {
      return "severity-medium";
    }

    return "severity-low";
  };

  // =========================
  // FORMAT DATE
  // =========================
  const formatDate = (date) => {
    if (!date) {
      return "Not available";
    }

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Not available";
    }

    return parsedDate.toLocaleString();
  };

  // =========================
  // AI HISTORY
  // =========================
  const aiHistory = useMemo(() => {
    const history = [];

    bugs.forEach((bug) => {
      if (
        Array.isArray(bug.aiAnalysisHistory) &&
        bug.aiAnalysisHistory.length > 0
      ) {
        bug.aiAnalysisHistory.forEach(
          (analysis, index) => {
            history.push({
              bugId: bug.id,
              bugTitle: bug.title,
              analysis,
              index,
            });
          }
        );

        return;
      }

      // Backward compatibility:
      // Old bugs may only have aiResult.
      if (bug.aiResult) {
        history.push({
          bugId: bug.id,
          bugTitle: bug.title,
          analysis: bug.aiResult,
          index: 0,
        });
      }
    });

    return history.sort((a, b) => {
      return (
        new Date(
          b.analysis?.analyzedAt || 0
        ) -
        new Date(
          a.analysis?.analyzedAt || 0
        )
      );
    });
  }, [bugs]);

  // =========================
  // AI FIX DISPLAY
  // =========================
  const getFixSteps = (suggestedFix) => {
    if (!suggestedFix) {
      return [];
    }

    return suggestedFix
      .split(/\n|(?=\d+\.)/)
      .map((item) => item.trim())
      .filter(Boolean);
  };

  // =========================
  // NAVIGATION
  // =========================
  const goToReport = () => {
    clearForm();
    setActivePage("report");
  };

  const goToHistory = () => {
    setActivePage("history");
  };

  const goBack = () => {
    if (onBack) {
      onBack();
    }
  };

  // =========================
  // RENDER
  // =========================
  return (
    <div className="report-bug-page">
      {/* ===================================== */}
      {/* SIDEBAR */}
      {/* ===================================== */}

      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-icon">🐞</div>

          <div>
            <h2>AI Bug Tracker</h2>
            <span>Smart Issue Management</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={
              activePage === "dashboard"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={goBack}
          >
            <span>📊</span>
            Dashboard
          </button>

          <button
            type="button"
            className={
              activePage === "report"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={goToReport}
          >
            <span>🐞</span>
            Report Bug
          </button>

          <button
            type="button"
            className={
              activePage === "history"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={goToHistory}
          >
            <span>📋</span>
            Bug History
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="user-profile">
            <div className="user-avatar">
              {(currentUser?.name ||
                currentUser?.email ||
                "U")
                .charAt(0)
                .toUpperCase()}
            </div>

            <div>
              <strong>
                {currentUser?.name ||
                  currentUser?.email ||
                  "User"}
              </strong>

              <small>
                {currentUser?.email || ""}
              </small>
            </div>
          </div>
        </div>
      </aside>

      {/* ===================================== */}
      {/* MAIN CONTENT */}
      {/* ===================================== */}

      <main className="main-content">
        {/* =================================== */}
        {/* TOP HEADER */}
        {/* =================================== */}

        <header className="top-header">
          <div>
            <h1>
              {activePage === "report"
                ? editingBugId
                  ? "Update Bug"
                  : "Report New Bug"
                : "Bug History"}
            </h1>

            <p>
              {activePage === "report"
                ? "Report, analyze and manage software issues"
                : "View and manage all reported bugs"}
            </p>
          </div>

          {activePage === "history" && (
            <button
              type="button"
              className="primary-btn"
              onClick={goToReport}
            >
              + Report New Bug
            </button>
          )}
        </header>

        {/* =================================== */}
        {/* REPORT PAGE */}
        {/* =================================== */}

        {activePage === "report" && (
          <section className="report-section">
            <form
              className="bug-form"
              onSubmit={handleSubmit}
            >
              {/* -------------------------------- */}
              {/* BUG DETAILS */}
              {/* -------------------------------- */}

              <div className="card">
                <div className="card-heading">
                  <div className="heading-icon">
                    🐞
                  </div>

                  <div>
                    <h2>Bug Details</h2>
                    <p>
                      Provide complete information about
                      the issue
                    </p>
                  </div>
                </div>

                <div className="form-group">
                  <label>
                    Bug Title <span>*</span>
                  </label>

                  <input
                    type="text"
                    value={title}
                    onChange={(e) =>
                      setTitle(e.target.value)
                    }
                    placeholder="Example: Login button not working"
                  />
                </div>

                <div className="form-group">
                  <label>
                    Description <span>*</span>
                  </label>

                  <textarea
                    rows="7"
                    value={description}
                    onChange={(e) =>
                      setDescription(e.target.value)
                    }
                    placeholder="Describe the bug, steps to reproduce, expected result and actual result..."
                  />
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Priority</label>

                    <select
                      value={priority}
                      onChange={(e) =>
                        setPriority(e.target.value)
                      }
                    >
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

                  <div className="form-group">
                    <label>Category</label>

                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value)
                      }
                    >
                      <option value="UI">UI</option>
                      <option value="Backend">
                        Backend
                      </option>
                      <option value="API">API</option>
                      <option value="Database">
                        Database
                      </option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Reporter</label>

                  <input
                    type="text"
                    value={
                      currentUser?.name ||
                      currentUser?.email ||
                      "Current User"
                    }
                    disabled
                  />
                </div>
              </div>

              {/* -------------------------------- */}
              {/* AI ANALYSIS */}
              {/* -------------------------------- */}

              <div className="card ai-card">
                <div className="card-heading">
                  <div className="heading-icon">
                    🤖
                  </div>

                  <div>
                    <h2>AI Bug Analysis</h2>

                    <p>
                      Automatically analyze the bug and
                      get smart recommendations
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className="ai-analyze-btn"
                  onClick={analyzeBug}
                  disabled={aiLoading}
                >
                  {aiLoading
                    ? "🤖 Analyzing..."
                    : "✨ Analyze with AI"}
                </button>

                {/* -------------------------------- */}
                {/* DUPLICATE RESULT */}
                {/* -------------------------------- */}

                {duplicateLoading && (
                  <div className="duplicate-box">
                    🔎 Checking for duplicate bugs...
                  </div>
                )}

                {duplicateResult && !duplicateLoading && (
                  <div
                    className={
                      duplicateResult.isDuplicate
                        ? "duplicate-box duplicate-found"
                        : "duplicate-box duplicate-clear"
                    }
                  >
                    {duplicateResult.isDuplicate ? (
                      <>
                        <strong>
                          ⚠️ Possible Duplicate Bug
                        </strong>

                        <p>
                          A similar bug may already exist
                          in the system.
                        </p>

                        {duplicateResult.similarBug && (
                          <p>
                            <strong>
                              Similar bug:
                            </strong>{" "}
                            {duplicateResult
                              .similarBug.title ||
                              "Existing bug"}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <strong>
                          ✅ No Duplicate Found
                        </strong>

                        <p>
                          This bug appears to be a new
                          issue.
                        </p>
                      </>
                    )}
                  </div>
                )}

                {/* -------------------------------- */}
                {/* AI RESULT */}
                {/* -------------------------------- */}

                {aiResult && (
                  <div className="ai-result-box">
                    <div className="ai-result-title">
                      <span>🤖</span>

                      <div>
                        <h3>
                          AI Analysis Result
                        </h3>

                        <p>
                          Analysis completed
                          successfully
                        </p>
                      </div>
                    </div>

                    <div className="ai-result-grid">
                      <div className="ai-result-item">
                        <span>Priority</span>

                        <strong
                          className={getPriorityClass(
                            aiResult.priority
                          )}
                        >
                          {aiResult.priority ||
                            "Not available"}
                        </strong>
                      </div>

                      <div className="ai-result-item">
                        <span>Category</span>

                        <strong>
                          {aiResult.category ||
                            "Not available"}
                        </strong>
                      </div>

                      <div className="ai-result-item">
                        <span>Severity</span>

                        <strong
                          className={getSeverityClass(
                            aiResult.severity
                          )}
                        >
                          {aiResult.severity ||
                            "Not available"}
                        </strong>
                      </div>

                      <div className="ai-result-item">
                        <span>Confidence</span>

                        <strong>
                          {aiResult.confidence !==
                          undefined
                            ? `${aiResult.confidence}%`
                            : "Not available"}
                        </strong>
                      </div>
                    </div>

                    {/* CONFIDENCE BAR */}
                    {aiResult.confidence !==
                      undefined && (
                      <div className="confidence-section">
                        <div className="confidence-header">
                          <span>
                            AI Confidence
                          </span>

                          <strong>
                            {aiResult.confidence}%
                          </strong>
                        </div>

                        <div className="confidence-bar">
                          <div
                            className="confidence-fill"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(
                                  0,
                                  Number(
                                    aiResult.confidence
                                  )
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* CAUSE */}
                    {aiResult.cause && (
                      <div className="ai-text">
                        <h4>
                          🔍 Possible Cause
                        </h4>

                        <p>{aiResult.cause}</p>
                      </div>
                    )}

                    {/* SUGGESTION */}
                    {aiResult.suggestion && (
                      <div className="ai-text">
                        <h4>
                          💡 Suggested Solution
                        </h4>

                        <p>
                          {aiResult.suggestion}
                        </p>
                      </div>
                    )}

                    {/* RECOMMENDED FIX */}
                    {aiResult.suggestedFix && (
                      <div className="ai-text">
                        <h4>
                          🛠️ AI Recommended Fix
                        </h4>

                        <div>
                          {getFixSteps(
                            aiResult.suggestedFix
                          ).map(
                            (step, index) => (
                              <p
                                key={index}
                                style={{
                                  marginBottom:
                                    "8px",
                                }}
                              >
                                {step}
                              </p>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {/* PRIORITY RECOMMENDATION */}
                    {aiResult.priorityRecommendation && (
                      <div className="ai-recommendation">
                        <h4>
                          ⚡ Priority Recommendation
                        </h4>

                        <p>
                          {
                            aiResult.priorityRecommendation
                          }
                        </p>
                      </div>
                    )}

                    <div className="ai-analysis-date">
                      Analyzed:{" "}
                      {formatDate(
                        aiResult.analyzedAt
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* -------------------------------- */}
              {/* FORM ACTIONS */}
              {/* -------------------------------- */}

              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={clearForm}
                >
                  Clear
                </button>

                <button
                  type="submit"
                  className="primary-btn"
                >
                  {editingBugId
                    ? "Update Bug"
                    : "Report Bug"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* =================================== */}
        {/* HISTORY PAGE */}
        {/* =================================== */}

        {activePage === "history" && (
          <section className="history-section">
            {/* -------------------------------- */}
            {/* STATISTICS */}
            {/* -------------------------------- */}

            <div className="stats-grid">
              <div className="stat-card">
                <span>Total Bugs</span>
                <strong>{totalBugs}</strong>
              </div>

              <div className="stat-card">
                <span>Open</span>
                <strong>{openBugs}</strong>
              </div>

              <div className="stat-card">
                <span>In Progress</span>
                <strong>{progressBugs}</strong>
              </div>

              <div className="stat-card">
                <span>Testing</span>
                <strong>{testingBugs}</strong>
              </div>

              <div className="stat-card">
                <span>Resolved</span>
                <strong>{resolvedBugs}</strong>
              </div>

              <div className="stat-card">
                <span>AI Analyzed</span>
                <strong>{analyzedBugs}</strong>
              </div>
            </div>

            {/* -------------------------------- */}
            {/* SEARCH / FILTER */}
            {/* -------------------------------- */}

            <div className="history-controls">
              <input
                type="text"
                value={search}
                onChange={(e) =>
                  setSearch(e.target.value)
                }
                placeholder="🔎 Search bugs..."
              />

              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value)
                }
              >
                <option value="All">All Status</option>
                {BUG_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value)
                }
              >
                <option value="newest">
                  Newest First
                </option>

                <option value="oldest">
                  Oldest First
                </option>

                <option value="priority">
                  Priority
                </option>
              </select>
            </div>

            {/* ================================= */}
            {/* AI ANALYSIS HISTORY */}
            {/* ================================= */}

            <div className="card ai-history-card">
              <div className="card-heading">
                <div className="heading-icon">
                  🤖
                </div>

                <div>
                  <h2>AI Analysis History</h2>

                  <p>
                    Previously generated AI analysis
                    and recommendations
                  </p>
                </div>
              </div>

              {aiHistory.length === 0 ? (
                <div className="ai-empty">
                  <div className="ai-empty-icon">
                    🤖
                  </div>

                  <h3>
                    No AI Analysis Yet
                  </h3>

                  <p>
                    Analyze a bug to see its AI
                    analysis history here.
                  </p>
                </div>
              ) : (
                <div className="ai-history-list">
                  {aiHistory.map(
                    (historyItem, index) => {
                      const analysis =
                        historyItem.analysis;

                      return (
                        <div
                          className="ai-result-box"
                          key={`${historyItem.bugId}-${historyItem.index}-${index}`}
                        >
                          {/* TITLE */}
                          <div className="ai-result-title">
                            <span>🤖</span>

                            <div>
                              <h3>
                                {
                                  historyItem.bugTitle
                                }
                              </h3>

                              <p>
                                Analysis #
                                {historyItem.index +
                                  1}
                              </p>
                            </div>
                          </div>

                          {/* RESULT GRID */}
                          <div className="ai-result-grid">
                            <div className="ai-result-item">
                              <span>
                                Priority
                              </span>

                              <strong
                                className={getPriorityClass(
                                  analysis?.priority
                                )}
                              >
                                {analysis?.priority ||
                                  "N/A"}
                              </strong>
                            </div>

                            <div className="ai-result-item">
                              <span>
                                Category
                              </span>

                              <strong>
                                {analysis?.category ||
                                  "N/A"}
                              </strong>
                            </div>

                            <div className="ai-result-item">
                              <span>
                                Severity
                              </span>

                              <strong
                                className={getSeverityClass(
                                  analysis?.severity
                                )}
                              >
                                {analysis?.severity ||
                                  "N/A"}
                              </strong>
                            </div>

                            <div className="ai-result-item">
                              <span>
                                Confidence
                              </span>

                              <strong>
                                {analysis
                                  ?.confidence !==
                                undefined
                                  ? `${analysis.confidence}%`
                                  : "N/A"}
                              </strong>
                            </div>
                          </div>

                          {/* CONFIDENCE BAR */}
                          {analysis?.confidence !==
                            undefined && (
                            <div className="confidence-section">
                              <div className="confidence-header">
                                <span>
                                  AI Confidence
                                </span>

                                <strong>
                                  {
                                    analysis.confidence
                                  }
                                  %
                                </strong>
                              </div>

                              <div className="confidence-bar">
                                <div
                                  className="confidence-fill"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.max(
                                        0,
                                        Number(
                                          analysis.confidence
                                        )
                                      )
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          {/* CAUSE */}
                          {analysis?.cause && (
                            <div className="ai-text">
                              <h4>
                                🔍 Possible Cause
                              </h4>

                              <p>
                                {analysis.cause}
                              </p>
                            </div>
                          )}

                          {/* SUGGESTION */}
                          {analysis?.suggestion && (
                            <div className="ai-text">
                              <h4>
                                💡 Suggested Solution
                              </h4>

                              <p>
                                {
                                  analysis.suggestion
                                }
                              </p>
                            </div>
                          )}

                          {/* FIX */}
                          {analysis?.suggestedFix && (
                            <div className="ai-text">
                              <h4>
                                🛠️ AI Recommended Fix
                              </h4>

                              <div>
                                {getFixSteps(
                                  analysis.suggestedFix
                                ).map(
                                  (
                                    step,
                                    stepIndex
                                  ) => (
                                    <p
                                      key={
                                        stepIndex
                                      }
                                      style={{
                                        marginBottom:
                                          "8px",
                                      }}
                                    >
                                      {step}
                                    </p>
                                  )
                                )}
                              </div>
                            </div>
                          )}

                          {/* PRIORITY */}
                          {analysis?.priorityRecommendation && (
                            <div className="ai-recommendation">
                              <h4>
                                ⚡ Priority
                                Recommendation
                              </h4>

                              <p>
                                {
                                  analysis.priorityRecommendation
                                }
                              </p>
                            </div>
                          )}

                          {/* DATE */}
                          <div className="ai-analysis-date">
                            📅 Analyzed:{" "}
                            {formatDate(
                              analysis?.analyzedAt
                            )}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>

            {/* ================================= */}
            {/* BUG LIST */}
            {/* ================================= */}

            <div className="bug-list">
              {displayedBugs.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">
                    🐞
                  </div>

                  <h3>No Bugs Found</h3>

                  <p>
                    No bugs match your current
                    search or filter.
                  </p>
                </div>
              ) : (
                displayedBugs.map((bug) => (
                  <div
                    className="bug-card"
                    key={bug.id}
                  >
                    {/* BUG HEADER */}
                    <div className="bug-card-header">
                      <div>
                        <h3>{bug.title}</h3>

                        <p>
                          {bug.description}
                        </p>
                      </div>

                      <div className="bug-badges">
                        <span
                          className={`priority-badge ${getPriorityClass(
                            bug.priority
                          )}`}
                        >
                          {bug.priority}
                        </span>

                        <span className="category-badge">
                          {bug.category}
                        </span>

                        <span
                          className={`status-badge ${getStatusClass(
                            getBugStatus(bug),
                            "status-badge"
                          )}`}
                        >
                          {getBugStatus(bug)}
                        </span>
                      </div>
                    </div>

                    {/* BUG INFO */}
                    <div className="bug-info">
                      <div>
                        <span>Developer</span>
                        <strong>
                          {bug.developerName ||
                            bug.developerEmail ||
                            bug.developer ||
                            "Unassigned"}
                        </strong>
                      </div>

                      <div>
                        <span>Reporter</span>
                        <strong>
                          {bug.reporter ||
                            "Unknown"}
                        </strong>
                      </div>

                      <div>
                        <span>Created</span>
                        <strong>
                          {formatDate(
                            bug.createdAt
                          )}
                        </strong>
                      </div>

                      <div>
                        <span>AI Analysis</span>

                        <strong>
                          {bug.aiResult ||
                          (Array.isArray(
                            bug.aiAnalysisHistory
                          ) &&
                            bug
                              .aiAnalysisHistory
                              .length > 0)
                            ? "🤖 Analyzed"
                            : "Not analyzed"}
                        </strong>
                      </div>
                    </div>

                    {/* BUG ACTIONS */}
                    <div className="bug-actions">
                      {canUserChangeBugStatus(
                        bug,
                        currentUser
                      ) && (
                        <select
                          className="status-select"
                          aria-label={`Update status for ${bug.title}`}
                          value={getBugStatus(bug)}
                          onChange={(event) =>
                            changeStatus({
                              ...bug,
                              status: event.target.value,
                            })
                          }
                        >
                          {BUG_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        className="edit-btn"
                        onClick={() =>
                          editBug(bug)
                        }
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="delete-btn"
                        onClick={() =>
                          deleteBug(bug.id)
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default ReportBug;