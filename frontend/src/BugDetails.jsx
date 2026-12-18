import { useEffect, useState } from "react";
import axios from "axios";
import {
  BUG_STATUSES,
  canUserChangeBugStatus,
  getBugStatus,
  getStatusClass,
} from "./bugStatus";
import API_URL from "./api";

function BugDetails({
  bug,
  currentUser,
  onBack,
  onUpdateBug,
  onDeleteBug,
}) {
  const isAdmin = currentUser?.role === "admin";
  const [developers, setDevelopers] = useState([]);
  const [developersLoading, setDevelopersLoading] = useState(isAdmin);
  const [developersError, setDevelopersError] = useState("");
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState("");

  useEffect(() => {
    if (!isAdmin) {
      return undefined;
    }

    let isActive = true;

    axios
      .get(`${API_URL}/users`)
      .then((response) => {
        if (isActive) {
          setDevelopers(
            response.data.filter(
              (user) => user.role === "developer"
            )
          );
        }
      })
      .catch((error) => {
        if (isActive) {
          setDevelopersError(
            error.response?.data?.message ||
              "Unable to load developers."
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setDevelopersLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [isAdmin]);

  const handleDeveloperChange = async (event) => {
    if (!onUpdateBug) {
      return;
    }

    const developerId = event.target.value;
    const developer = developers.find(
      (user) => String(user.id) === developerId
    );

    const updatedBug = {
      ...bug,
      developerId: developer ? developer.id : null,
      developerName: developer?.name || "",
      developerEmail: developer?.email || "",
      developer: developer?.name || "",
      status: getBugStatus(bug),
    };

    setAssignmentSaving(true);
    setAssignmentError("");

    try {
      await onUpdateBug(updatedBug);
    } catch (error) {
      setAssignmentError(
        error.response?.data?.message ||
          "Unable to update the developer assignment."
      );
    } finally {
      setAssignmentSaving(false);
    }
  };

  const canChangeStatus = canUserChangeBugStatus(
    bug,
    currentUser
  );

  const handleStatusChange = async (event) => {
    if (!onUpdateBug || !canChangeStatus) {
      return;
    }

    const status = event.target.value;
    setStatusSaving(true);
    setStatusError("");

    try {
      await onUpdateBug({
        ...bug,
        status,
      });
    } catch (error) {
      setStatusError(
        error.response?.data?.message ||
          "Unable to update bug status."
      );
    } finally {
      setStatusSaving(false);
    }
  };

  // =====================================================
  // BUG NOT FOUND
  // =====================================================

  if (!bug) {
    return (
      <div className="bug-details-page">
        <div className="bug-not-found">
          <div className="not-found-icon">🐞</div>

          <h2>Bug not found</h2>

          <p>
            The requested bug could not be found.
          </p>

          <button className="back-btn" onClick={onBack}>
            ← Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  // =====================================================
  // EDIT BUG
  // =====================================================

  const handleEdit = async () => {
    const newTitle = window.prompt(
      "Enter new bug title:",
      bug.title || ""
    );

    if (newTitle === null) {
      return;
    }

    const newDescription = window.prompt(
      "Enter new bug description:",
      bug.description || ""
    );

    if (newDescription === null) {
      return;
    }

    if (newTitle.trim() === "") {
      alert("Bug title cannot be empty");
      return;
    }

    if (newDescription.trim() === "") {
      alert("Bug description cannot be empty");
      return;
    }

    const updatedBug = {
      ...bug,
      title: newTitle.trim(),
      description: newDescription.trim(),
      status: getBugStatus(bug),
      updatedAt: new Date().toLocaleString(),
    };

    if (onUpdateBug) {
      try {
        await onUpdateBug(updatedBug);
      } catch (error) {
        alert(
          error.response?.data?.message ||
            "Unable to update bug."
        );
      }
    }
  };

  // =====================================================
  // DELETE BUG
  // =====================================================

  const handleDelete = () => {
    if (!onDeleteBug) {
      return;
    }

    onDeleteBug(bug.id);
  };

  // =====================================================
  // STATUS CLASS
  // =====================================================

  const status = getBugStatus(bug);
  const statusClass = getStatusClass(status, "details-status");

  // =====================================================
  // PRIORITY CLASS
  // =====================================================

  const priorityClass =
    bug.priority === "High"
      ? "details-priority-high"
      : bug.priority === "Medium"
      ? "details-priority-medium"
      : "details-priority-low";

  // =====================================================
  // UI
  // =====================================================

  return (
    <div className="bug-details-page">

      {/* =================================================
          TOP NAVIGATION
      ================================================= */}

      <div className="bug-details-nav">

        <button
          className="details-back-btn"
          onClick={onBack}
        >
          <span>←</span>
          Back to Dashboard
        </button>

        <div className="bug-action-buttons">

          <button
            className="details-edit-btn"
            onClick={handleEdit}
          >
            ✏️ Edit Bug
          </button>

          <button
            className="details-delete-btn"
            onClick={handleDelete}
          >
            🗑️ Delete Bug
          </button>

        </div>

      </div>

      {/* =================================================
          PAGE HEADER
      ================================================= */}

      <div className="bug-details-header">

        <div className="bug-details-icon">
          🐞
        </div>

        <div className="bug-details-heading">

          <div className="details-online">
            <span></span>
            BUG DETAILS
          </div>

          <h1>
            Bug Details
          </h1>

          <p>
            Complete information about the reported bug
          </p>

        </div>

      </div>

      {/* =================================================
          BUG TITLE + DESCRIPTION
      ================================================= */}

      <div className="bug-details-card bug-summary-card">

        <div className="summary-label">
          <span>🐞</span>
          REPORTED BUG
        </div>

        <h2>
          {bug.title}
        </h2>

        <div className="bug-description">

          <h3>
            📝 Description
          </h3>

          <p>
            {bug.description ||
              "No description available."}
          </p>

        </div>

      </div>

      {/* =================================================
          BUG INFORMATION
      ================================================= */}

      <div className="bug-details-card">

        <div className="section-title">

          <div className="section-title-icon">
            📋
          </div>

          <div>
            <h2>Bug Information</h2>
            <p>Detailed information about this issue</p>
          </div>

        </div>

        <div className="bug-info-grid">

          {/* STATUS */}

          <div className="bug-info-item bug-status-info-item">

            <span className="info-label">
              📌 Status
            </span>

            <strong className={statusClass}>
              {status}
            </strong>

            {canChangeStatus && (
              <div className="status-control">
                <label htmlFor="bug-status">
                  Update Status
                </label>
                <select
                  id="bug-status"
                  value={status}
                  onChange={handleStatusChange}
                  disabled={statusSaving}
                >
                  {BUG_STATUSES.map((bugStatus) => (
                    <option key={bugStatus} value={bugStatus}>
                      {bugStatus}
                    </option>
                  ))}
                </select>
                {statusSaving && <small>Saving status…</small>}
                {statusError && (
                  <small className="status-error">
                    {statusError}
                  </small>
                )}
              </div>
            )}

          </div>

          {/* PRIORITY */}

          <div className="bug-info-item">

            <span className="info-label">
              🎯 Priority
            </span>

            <strong className={priorityClass}>
              {bug.priority || "Not Set"}
            </strong>

          </div>

          {/* CATEGORY */}

          <div className="bug-info-item">

            <span className="info-label">
              📂 Category
            </span>

            <strong>
              {bug.category || "Not Specified"}
            </strong>

          </div>

          {/* DEVELOPER */}

          <div className="bug-info-item">

            <span className="info-label">
              👨‍💻 Developer
            </span>

            <strong>
              {bug.developerName ||
                bug.developerEmail ||
                bug.developer ||
                "Unassigned"}
            </strong>

            {isAdmin && (
              <div className="developer-assignment-control">
                <label htmlFor="bug-developer-assignment">
                  Assign Developer
                </label>
                <select
                  id="bug-developer-assignment"
                  value={
                    bug.developerId !== undefined &&
                    bug.developerId !== null &&
                    bug.developerId !== ""
                      ? String(bug.developerId)
                      : bug.developerName ||
                          bug.developerEmail ||
                          bug.developer
                      ? "legacy"
                      : ""
                  }
                  onChange={handleDeveloperChange}
                  disabled={
                    developersLoading || assignmentSaving
                  }
                >
                  <option value="">Unassigned</option>
                  {(bug.developerName ||
                    bug.developerEmail ||
                    bug.developer) &&
                    (bug.developerId === undefined ||
                      bug.developerId === null ||
                      bug.developerId === "") && (
                      <option value="legacy" disabled>
                        Existing assignment —{" "}
                        {bug.developerName ||
                          bug.developerEmail ||
                          bug.developer}
                      </option>
                    )}
                  {developers.map((developer) => (
                    <option
                      key={developer.id}
                      value={String(developer.id)}
                    >
                      {developer.name} ({developer.email})
                    </option>
                  ))}
                </select>
                {developersLoading && (
                  <small>Loading developers…</small>
                )}
                {!developersLoading &&
                  !developersError &&
                  developers.length === 0 && (
                    <small>No developers are available.</small>
                  )}
                {developersError && (
                  <small className="assignment-error">
                    {developersError}
                  </small>
                )}
                {assignmentSaving && (
                  <small>Saving assignment…</small>
                )}
                {assignmentError && (
                  <small className="assignment-error">
                    {assignmentError}
                  </small>
                )}
              </div>
            )}

          </div>

          {/* BUG ID */}

          <div className="bug-info-item">

            <span className="info-label">
              🆔 Bug ID
            </span>

            <strong>
              #{bug.id || "N/A"}
            </strong>

          </div>

          {/* REPORTED */}

          <div className="bug-info-item">

            <span className="info-label">
              📅 Reported
            </span>

            <strong>
              {bug.reportedAt ||
                bug.createdAt ||
                "Not Available"}
            </strong>

          </div>

          {/* UPDATED */}

          <div className="bug-info-item">

            <span className="info-label">
              🕒 Last Updated
            </span>

            <strong>
              {bug.updatedAt ||
                "Not Updated Yet"}
            </strong>

          </div>

        </div>

      </div>

      {/* =================================================
          AI ANALYSIS
      ================================================= */}

      {bug.aiResult ? (

        <div className="ai-analysis-card">

          <div className="ai-analysis-header">

            <div className="ai-analysis-icon">
              🤖
            </div>

            <div>
              <h2>AI Bug Analysis</h2>

              <p>
                AI-generated analysis and recommendations
                for this bug.
              </p>
            </div>

          </div>

          {/* AI BADGES */}

          <div className="ai-badges">

            <div className="ai-badge-box">

              <span>
                AI Priority
              </span>

              <strong
                className={
                  bug.aiResult.priority === "High"
                    ? "badge-high"
                    : bug.aiResult.priority === "Medium"
                    ? "badge-medium"
                    : "badge-low"
                }
              >
                {bug.aiResult.priority ||
                  "Not Available"}
              </strong>

            </div>

            <div className="ai-badge-box">

              <span>
                AI Category
              </span>

              <strong className="badge-category">
                {bug.aiResult.category ||
                  "Not Available"}
              </strong>

            </div>

          </div>

          {/* POSSIBLE CAUSE */}

          <div className="saved-ai-result">

            <div className="ai-result-heading">
              <span>🔍</span>
              <h4>Possible Cause</h4>
            </div>

            <p>
              {bug.aiResult.possibleCause ||
                bug.aiResult.cause ||
                "Not Available"}
            </p>

          </div>

          {/* SUGGESTED SOLUTION */}

          <div className="saved-ai-result">

            <div className="ai-result-heading">
              <span>💡</span>
              <h4>Suggested Solution</h4>
            </div>

            <p>
              {bug.aiResult.suggestedSolution ||
                bug.aiResult.suggestion ||
                "Not Available"}
            </p>

          </div>

        </div>

      ) : (

        <div className="bug-details-card no-ai-card">

          <div className="no-ai-icon">
            🤖
          </div>

          <div>
            <h2>AI Analysis</h2>

            <p>
              AI analysis is not available for this
              bug yet.
            </p>
          </div>

        </div>

      )}

      {/* =================================================
          BOTTOM ACTION
      ================================================= */}

      <div className="bug-details-bottom">

        <button
          className="details-bottom-back"
          onClick={onBack}
        >
          ← Back to Dashboard
        </button>

      </div>

    </div>
  );
}

export default BugDetails;