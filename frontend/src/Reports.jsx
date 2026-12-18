import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BUG_STATUSES, getBugStatus, getStatusClass } from "./bugStatus";
import "./Reports.css";

const PRIORITIES = ["Critical", "High", "Medium", "Low"];
const MISSING_PRIORITY = "__missing_priority__";
const MISSING_CATEGORY = "__missing_category__";

function parseBugDate(value, dayFirst) {
  if (!value) return null;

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

    if (period) hour = hour % 12 + (period === "PM" ? 12 : 0);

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
}

function getBugTimestamp(bug) {
  return (
    parseBugDate(bug.createdAt, true) ??
    parseBugDate(bug.reportedAt, false) ??
    parseBugDate(bug.updatedAt, false)
  );
}

function getDisplayDate(timestamp) {
  return timestamp === null
    ? "Date unavailable"
    : new Date(timestamp).toLocaleDateString();
}

function groupRecords(records, getName) {
  const groups = new Map();

  records.forEach((bug) => {
    const name = getName(bug);
    groups.set(name, (groups.get(name) || 0) + 1);
  });

  return Array.from(groups, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function Reports({
  bugs = [],
  currentUser,
  bugsLoading = false,
  bugsError = "",
  onRetryBugs,
  onBack,
  onLogout,
}) {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
  const isAdmin = currentUser?.role === "admin";

  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          bugs
            .map((bug) => String(bug.category || "").trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [bugs]
  );
  const priorities = useMemo(() => {
    const discovered = bugs
      .map((bug) => String(bug.priority || "").trim())
      .filter((priority) => priority && !PRIORITIES.includes(priority))
      .sort((a, b) => a.localeCompare(b));

    return [...PRIORITIES, ...discovered];
  }, [bugs]);

  const filteredBugs = useMemo(
    () =>
      bugs.filter((bug) => {
        const timestamp = getBugTimestamp(bug);
        const bugDate = timestamp === null
          ? ""
          : (() => {
              const date = new Date(timestamp);
              const year = date.getFullYear();
              const month = String(date.getMonth() + 1).padStart(2, "0");
              const day = String(date.getDate()).padStart(2, "0");
              return `${year}-${month}-${day}`;
            })();

        return (
          (!startDate || (bugDate && bugDate >= startDate)) &&
          (!endDate || (bugDate && bugDate <= endDate)) &&
          (statusFilter === "All" || getBugStatus(bug) === statusFilter) &&
          (priorityFilter === "All" ||
            (priorityFilter === MISSING_PRIORITY
              ? !String(bug.priority || "").trim()
              : String(bug.priority || "").trim() === priorityFilter)) &&
          (categoryFilter === "All" ||
            (categoryFilter === MISSING_CATEGORY
              ? !String(bug.category || "").trim()
              : String(bug.category || "").trim() === categoryFilter))
        );
      }),
    [bugs, startDate, endDate, statusFilter, priorityFilter, categoryFilter]
  );

  const resolvedCount = filteredBugs.filter(
    (bug) => getBugStatus(bug) === "Resolved"
  ).length;
  const unresolvedCount = filteredBugs.length - resolvedCount;
  const resolutionRate = filteredBugs.length
    ? Math.round((resolvedCount / filteredBugs.length) * 100)
    : 0;

  const statusGroups = BUG_STATUSES.map((name) => ({
    name,
    count: filteredBugs.filter((bug) => getBugStatus(bug) === name).length,
  }));
  const priorityGroups = groupRecords(filteredBugs, (bug) =>
    String(bug.priority || "").trim() || "Not set"
  );
  const categoryGroups = groupRecords(filteredBugs, (bug) =>
    String(bug.category || "").trim() || "Uncategorized"
  );
  const reportCharts = [
    {
      title: "Bugs by status",
      data: statusGroups,
      color: "#818cf8",
    },
    {
      title: "Bugs by priority",
      data: priorityGroups,
      color: "#c084fc",
    },
    {
      title: "Bugs by category",
      data: categoryGroups,
      color: "#38bdf8",
    },
  ];

  const developerGroups = useMemo(() => {
    if (!isAdmin) return [];

    const assigned = new Map();
    filteredBugs.forEach((bug) => {
      const assignedName = String(
        bug.developerName || bug.developerEmail || bug.developer || ""
      ).trim();
      const hasDeveloperId =
        bug.developerId !== undefined &&
        bug.developerId !== null &&
        bug.developerId !== "";

      if (!assignedName && !hasDeveloperId) return;

      const name = assignedName || `Developer ${bug.developerId}`;
      const key =
        hasDeveloperId
          ? String(bug.developerId)
          : name.toLowerCase();

      if (!assigned.has(key)) assigned.set(key, { name, bugs: [] });
      assigned.get(key).bugs.push(bug);
    });

    return Array.from(assigned.values())
      .map(({ name, bugs: developerBugs }) => ({
        name,
        total: developerBugs.length,
        resolved: developerBugs.filter(
          (bug) => getBugStatus(bug) === "Resolved"
        ).length,
        unresolved: developerBugs.filter(
          (bug) => getBugStatus(bug) !== "Resolved"
        ).length,
      }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [filteredBugs, isAdmin]);

  const clearFilters = () => {
    setStartDate("");
    setEndDate("");
    setStatusFilter("All");
    setPriorityFilter("All");
    setCategoryFilter("All");
  };

  const hasFilters =
    startDate !== "" ||
    endDate !== "" ||
    statusFilter !== "All" ||
    priorityFilter !== "All" ||
    categoryFilter !== "All";

  const exportDate = new Date();
  const exportDateString = [
    exportDate.getFullYear(),
    String(exportDate.getMonth() + 1).padStart(2, "0"),
    String(exportDate.getDate()).padStart(2, "0"),
  ].join("-");

  const activeFilters = [
    startDate && `Start date: ${startDate}`,
    endDate && `End date: ${endDate}`,
    statusFilter !== "All" && `Status: ${statusFilter}`,
    priorityFilter !== "All" &&
      `Priority: ${priorityFilter === MISSING_PRIORITY ? "Not set" : priorityFilter}`,
    categoryFilter !== "All" &&
      `Category: ${categoryFilter === MISSING_CATEGORY ? "Uncategorized" : categoryFilter}`,
  ].filter(Boolean);

  const getExportRows = () =>
    filteredBugs.map((bug) => {
      const createdTimestamp =
        parseBugDate(bug.createdAt, true) ??
        parseBugDate(bug.reportedAt, false);
      const updatedTimestamp = parseBugDate(bug.updatedAt, false);

      return [
        bug.id ?? "",
        bug.title || "Untitled bug",
        getBugStatus(bug),
        bug.priority || "",
        String(bug.category || "").trim(),
        bug.developerName || bug.developerEmail || bug.developer || "Unassigned",
        createdTimestamp === null ? "" : new Date(createdTimestamp).toLocaleDateString(),
        updatedTimestamp === null ? "" : new Date(updatedTimestamp).toLocaleDateString(),
      ];
    });

  const handleExportCsv = () => {
    setExportError("");
    setExporting("csv");

    try {
      const headers = [
        "Bug ID",
        "Title",
        "Status",
        "Priority",
        "Category",
        "Assigned Developer",
        "Created Date",
        "Updated Date",
      ];
      const escapeCell = (value) => {
        let text = String(value ?? "");
        if (/^[\s\uFEFF]*[=+\-@]/.test(text)) {
          text = `'${text}`;
        }
        return `"${text.replaceAll('"', '""')}"`;
      };
      const rows = getExportRows();
      const csv = [headers, ...rows]
        .map((row) => row.map(escapeCell).join(","))
        .join("\r\n");
      const blob = new Blob(["\uFEFF", csv], {
        type: "text/csv;charset=utf-8",
      });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `bug-report-${exportDateString}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (error) {
      console.error("CSV export failed:", error);
      setExportError("Unable to export CSV. Please try again.");
    } finally {
      setExporting("");
    }
  };

  const handleExportPdf = async () => {
    setExportError("");
    setExporting("pdf");

    try {
      const { jsPDF } = await import("jspdf");
      const documentPdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });
      const pageWidth = documentPdf.internal.pageSize.getWidth();
      const pageHeight = documentPdf.internal.pageSize.getHeight();
      const margin = 11;
      const footerSpace = 13;
      const columnWidths = [17, 52, 28, 23, 30, 50, 37, 37];
      const tableHeaders = [
        "Bug ID",
        "Title",
        "Status",
        "Priority",
        "Category",
        "Assigned Developer",
        "Created",
        "Updated",
      ];
      const tableWidth = columnWidths.reduce((sum, width) => sum + width, 0);
      const lineHeight = 3.6;
      const cellPadding = 2;
      const tableBottom = pageHeight - footerSpace;
      let y = margin;

      documentPdf.setFont("helvetica", "bold");
      documentPdf.setFontSize(18);
      documentPdf.setTextColor(36, 28, 74);
      documentPdf.text("Bug Reports & Analytics", margin, y + 6);
      y += 12;

      documentPdf.setFont("helvetica", "normal");
      documentPdf.setFontSize(9);
      documentPdf.setTextColor(80, 85, 105);
      documentPdf.text(`Exported: ${exportDate.toLocaleString()}`, margin, y);
      y += 6;

      const filterText = activeFilters.length
        ? `Applied filters: ${activeFilters.join(" | ")}`
        : "Applied filters: None";
      const filterLines = documentPdf.splitTextToSize(
        filterText,
        pageWidth - margin * 2
      );
      documentPdf.text(filterLines, margin, y);
      y += filterLines.length * 4 + 3;

      documentPdf.setFont("helvetica", "bold");
      documentPdf.setFontSize(10);
      documentPdf.setTextColor(35, 39, 58);
      documentPdf.text(
        `Total: ${filteredBugs.length}    Resolved: ${resolvedCount}    Unresolved: ${unresolvedCount}    Resolution rate: ${resolutionRate}%`,
        margin,
        y
      );
      y += 8;

      if (y + 8 > tableBottom) {
        documentPdf.addPage();
        y = margin;
      }

      const drawTableHeader = () => {
        documentPdf.setFillColor(57, 43, 112);
        documentPdf.setDrawColor(57, 43, 112);
        documentPdf.rect(margin, y, tableWidth, 8, "FD");
        documentPdf.setFont("helvetica", "bold");
        documentPdf.setFontSize(7);
        documentPdf.setTextColor(255, 255, 255);
        let x = margin;
        tableHeaders.forEach((header, index) => {
          const lines = documentPdf.splitTextToSize(
            header,
            columnWidths[index] - cellPadding * 2
          );
          documentPdf.text(lines, x + cellPadding, y + 5);
          x += columnWidths[index];
        });
        y += 8;
      };

      drawTableHeader();
      const rows = getExportRows();

      if (!rows.length) {
        documentPdf.setFont("helvetica", "normal");
        documentPdf.setFontSize(9);
        documentPdf.setTextColor(80, 85, 105);
        documentPdf.text("No bugs match the current report filters.", margin, y + 7);
        y += 13;
      }

      rows.forEach((row, rowIndex) => {
        const cellLines = row.map((value, index) =>
          documentPdf.splitTextToSize(
            String(value ?? "") || "—",
            columnWidths[index] - cellPadding * 2
          )
        );
        const maxLines = Math.max(...cellLines.map((lines) => lines.length));
        let lineOffset = 0;

        while (lineOffset < maxLines) {
          let availableLines = Math.floor(
            (tableBottom - y - cellPadding * 2) / lineHeight
          );

          if (availableLines < 1) {
            documentPdf.addPage();
            y = margin;
            drawTableHeader();
            availableLines = Math.floor(
              (tableBottom - y - cellPadding * 2) / lineHeight
            );
          }

          const segmentLines = Math.min(
            availableLines,
            maxLines - lineOffset
          );
          const segmentHeight =
            segmentLines * lineHeight + cellPadding * 2;
          const backgroundColor =
            rowIndex % 2 === 0 ? [247, 246, 252] : [255, 255, 255];
          documentPdf.setDrawColor(220, 220, 232);
          documentPdf.setFillColor(...backgroundColor);
          documentPdf.rect(margin, y, tableWidth, segmentHeight, "FD");

          let x = margin;
          cellLines.forEach((lines, index) => {
            const visibleLines = lines.slice(
              lineOffset,
              lineOffset + segmentLines
            );
            documentPdf.setDrawColor(224, 224, 235);
            documentPdf.line(
              x + columnWidths[index],
              y,
              x + columnWidths[index],
              y + segmentHeight
            );
            documentPdf.setFont("helvetica", "normal");
            documentPdf.setFontSize(7);
            documentPdf.setTextColor(38, 42, 60);
            if (visibleLines.length) {
              documentPdf.text(
                visibleLines,
                x + cellPadding,
                y + cellPadding + 2.5
              );
            }
            x += columnWidths[index];
          });

          y += segmentHeight;
          lineOffset += segmentLines;
        }
      });

      const pageCount = documentPdf.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        documentPdf.setPage(page);
        documentPdf.setFont("helvetica", "normal");
        documentPdf.setFontSize(8);
        documentPdf.setTextColor(105, 105, 125);
        documentPdf.text(
          `Page ${page} of ${pageCount}`,
          pageWidth - margin,
          pageHeight - 5,
          { align: "right" }
        );
      }

      documentPdf.save(`bug-report-${exportDateString}.pdf`);
    } catch (error) {
      console.error("PDF export failed:", error);
      setExportError("Unable to export PDF. Please try again.");
    } finally {
      setExporting("");
    }
  };

  return (
    <div className="reports-page">
      <header className="ai-navbar reports-navbar">
        <div className="brand-section">
          <div className="brand-icon" aria-hidden="true">🐞</div>
          <div>
            <h2>AI Bug Tracker</h2>
            <span>Bug Reports &amp; Analytics</span>
          </div>
        </div>
        <div className="nav-right">
          <button type="button" className="reports-nav-btn" onClick={onBack}>
            Dashboard
          </button>
          <div className="user-info">
            <div className="user-avatar">
              {(currentUser?.name || "U").charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>{currentUser?.name || "User"}</strong>
              <small>{isAdmin ? "Administrator" : currentUser?.role || "User"}</small>
            </div>
          </div>
          <button type="button" className="logout-modern" onClick={onLogout}>
            ↪ Logout
          </button>
        </div>
      </header>

      <main className="reports-main">
        <section className="reports-heading">
          <div>
            <span className="reports-eyebrow">ANALYTICS OVERVIEW</span>
            <h1>Bug Reports</h1>
            <p>
              {isAdmin
                ? "Explore system-wide bug trends and resolution performance."
                : currentUser?.role === "developer"
                ? "Review analytics for bugs assigned to you."
                : "Review analytics for the bugs you reported."}
            </p>
          </div>
          <div className="reports-export-actions">
            <button
              type="button"
              className="reports-export-btn"
              onClick={handleExportCsv}
              disabled={bugsLoading || Boolean(bugsError) || exporting !== ""}
            >
              {exporting === "csv" ? "Exporting CSV…" : "Export CSV"}
            </button>
            <button
              type="button"
              className="reports-export-btn reports-export-pdf"
              onClick={handleExportPdf}
              disabled={bugsLoading || Boolean(bugsError) || exporting !== ""}
            >
              {exporting === "pdf" ? "Exporting PDF…" : "Export PDF"}
            </button>
          </div>
        </section>

        {exportError && (
          <p className="reports-export-error" role="alert">
            {exportError}
          </p>
        )}

        {bugsLoading ? (
          <div className="reports-state" role="status">
            <span className="reports-spinner" aria-hidden="true" />
            Loading your authorized bug reports…
          </div>
        ) : bugsError ? (
          <div className="reports-state reports-error" role="alert">
            <div>
              <strong>Could not load report data</strong>
              <p>{bugsError}</p>
            </div>
            {onRetryBugs && (
              <button type="button" onClick={onRetryBugs}>Try Again</button>
            )}
          </div>
        ) : (
          <>
            <section className="reports-metrics" aria-label="Bug metrics">
              <article className="report-metric">
                <span>Total bugs</span>
                <strong>{filteredBugs.length}</strong>
                <small>Matching current filters</small>
              </article>
              <article className="report-metric">
                <span>Resolved</span>
                <strong>{resolvedCount}</strong>
                <small>Completed issues</small>
              </article>
              <article className="report-metric">
                <span>Unresolved</span>
                <strong>{unresolvedCount}</strong>
                <small>Still in the workflow</small>
              </article>
              <article className="report-metric report-rate">
                <span>Resolution rate</span>
                <strong>{resolutionRate}%</strong>
                <small>{resolvedCount} of {filteredBugs.length} resolved</small>
              </article>
            </section>

            <section className="reports-card reports-filters">
              <div className="reports-section-heading">
                <div>
                  <h2>Filter reports</h2>
                  <p>Combine date range, status, priority, and category.</p>
                </div>
                {hasFilters && (
                  <button
                    type="button"
                    className="reports-clear"
                    onClick={clearFilters}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
              <div className="reports-filter-grid">
                <label>
                  From date
                  <input
                    type="date"
                    value={startDate}
                    max={endDate || undefined}
                    onChange={(event) => setStartDate(event.target.value)}
                  />
                </label>
                <label>
                  To date
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                </label>
                <label>
                  Status
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                  >
                    <option value="All">All statuses</option>
                    {BUG_STATUSES.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    value={priorityFilter}
                    onChange={(event) => setPriorityFilter(event.target.value)}
                  >
                    <option value="All">All priorities</option>
                    {priorities.map((priority) => (
                      <option key={priority} value={priority}>{priority}</option>
                    ))}
                    <option value={MISSING_PRIORITY}>Not set</option>
                  </select>
                </label>
                <label>
                  Category
                  <select
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="All">All categories</option>
                    {categories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                    <option value={MISSING_CATEGORY}>Uncategorized</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="reports-summary-grid" aria-label="Bug analytics charts">
              {reportCharts.map(({ title, data, color }) => (
                <article className="reports-card reports-breakdown" key={title}>
                  <div className="reports-section-heading">
                    <h2>{title}</h2>
                    <span>{filteredBugs.length} total</span>
                  </div>
                  {data.length && filteredBugs.length ? (
                    <div
                      className="reports-chart"
                      style={{
                        height: `${Math.max(200, Math.min(data.length * 36, 360))}px`,
                      }}
                      role="img"
                      aria-label={`${title} chart`}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data}
                          layout="vertical"
                          margin={{ top: 4, right: 18, bottom: 4, left: 4 }}
                        >
                          <CartesianGrid
                            stroke="rgba(148, 163, 184, 0.12)"
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            allowDecimals={false}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#94a3b8", fontSize: 11 }}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={94}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#cbd5e1", fontSize: 11 }}
                          />
                          <Tooltip
                            cursor={{ fill: "rgba(129, 140, 248, 0.08)" }}
                            contentStyle={{
                              background: "#171a32",
                              border: "1px solid rgba(129, 140, 248, 0.3)",
                              borderRadius: 8,
                              color: "#f8fafc",
                            }}
                          />
                          <Bar
                            dataKey="count"
                            name="Bugs"
                            fill={color}
                            radius={[0, 5, 5, 0]}
                            maxBarSize={22}
                          >
                            <LabelList
                              dataKey="count"
                              position="right"
                              fill="#cbd5e1"
                              fontSize={11}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="reports-no-data">No data for these filters.</p>
                  )}
                </article>
              ))}
            </section>

            {isAdmin && (
              <section className="reports-card reports-developers">
                <div className="reports-section-heading">
                  <div>
                    <h2>Developer workload</h2>
                    <p>Assigned bug totals and resolution progress.</p>
                  </div>
                </div>
                {developerGroups.length ? (
                  <div className="reports-table-wrap">
                    <table className="reports-table">
                      <thead>
                        <tr>
                          <th scope="col">Developer</th>
                          <th scope="col">Total</th>
                          <th scope="col">Resolved</th>
                          <th scope="col">Unresolved</th>
                        </tr>
                      </thead>
                      <tbody>
                        {developerGroups.map((developer) => (
                          <tr key={developer.name}>
                            <td>{developer.name}</td>
                            <td>{developer.total}</td>
                            <td>{developer.resolved}</td>
                            <td>{developer.unresolved}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="reports-no-data">No assigned bugs match these filters.</p>
                )}
              </section>
            )}

            <section className="reports-card reports-table-card">
              <div className="reports-section-heading">
                <div>
                  <h2>Bug details</h2>
                  <p>{filteredBugs.length} matching record{filteredBugs.length === 1 ? "" : "s"}</p>
                </div>
              </div>
              {filteredBugs.length ? (
                <div className="reports-table-wrap">
                  <table className="reports-table">
                    <thead>
                      <tr>
                        <th scope="col">Bug ID</th>
                        <th scope="col">Title</th>
                        <th scope="col">Status</th>
                        <th scope="col">Priority</th>
                        <th scope="col">Category</th>
                        <th scope="col">Assignee</th>
                        <th scope="col">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBugs.map((bug, index) => {
                        const timestamp = getBugTimestamp(bug);
                        return (
                          <tr key={bug.id ?? `bug-${index}`}>
                            <td>#{bug.id ?? "—"}</td>
                            <td className="reports-bug-title">{bug.title || "Untitled bug"}</td>
                            <td>
                              <span className={getStatusClass(getBugStatus(bug), "tag")}>
                                {getBugStatus(bug)}
                              </span>
                            </td>
                            <td>{bug.priority || "Not set"}</td>
                            <td>{String(bug.category || "").trim() || "Uncategorized"}</td>
                            <td>{bug.developerName || bug.developerEmail || bug.developer || "Unassigned"}</td>
                            <td>{getDisplayDate(timestamp)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="reports-empty">
                  <strong>{bugs.length ? "No bugs match these filters" : "No bug reports yet"}</strong>
                  <p>
                    {bugs.length
                      ? "Adjust or clear your filters to see more records."
                      : "Reports will appear here when bugs are available to your account."}
                  </p>
                  {hasFilters && (
                    <button type="button" className="reports-clear" onClick={clearFilters}>
                      Clear Filters
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default Reports;
