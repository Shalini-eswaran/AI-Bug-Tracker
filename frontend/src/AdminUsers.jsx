import { useEffect, useState } from "react";
import axios from "axios";
import "./AdminUsers.css";
import API_URL from "./api";

function AdminUsers({ onBack }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);

  // =====================================================
  // FETCH USERS
  // =====================================================

  const fetchUsers = async () => {
    try {
      setLoading(true);

      const token = localStorage.getItem("token");

      axios.defaults.headers.common["Authorization"] =
        `Bearer ${token}`;

      const response = await axios.get(
        `${API_URL}/users`
      );

      setUsers(response.data);

      console.log(
        "✅ Users fetched:",
        response.data
      );
    } catch (error) {
      console.error(
        "❌ Fetch Users Error:",
        error.response?.data?.message ||
          error.message
      );

      alert(
        "❌ Unable to load users."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // =====================================================
  // CHANGE ROLE
  // =====================================================

  const handleRoleChange = async (userId, newRole) => {
    try {
      setUpdatingId(userId);

      const token = localStorage.getItem("token");

      axios.defaults.headers.common["Authorization"] =
        `Bearer ${token}`;

      const response = await axios.put(
        `${API_URL}/users/${userId}/role`,
        {
          role: newRole,
        }
      );

      console.log(
        "✅ Role updated:",
        response.data
      );

      // Update UI immediately
      setUsers((previousUsers) =>
        previousUsers.map((user) =>
          Number(user.id) === Number(userId)
            ? {
                ...user,
                role: newRole,
              }
            : user
        )
      );

      alert(
        "✅ User role updated successfully!"
      );
    } catch (error) {
      console.error(
        "❌ Role Update Error:",
        error.response?.data?.message ||
          error.message
      );

      alert(
        "❌ Failed to update user role."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return (
      <div className="admin-users-page">
        <div className="admin-users-card">
          <h2>👥 User Management</h2>

          <p className="loading-text">
            Loading users...
          </p>
        </div>
      </div>
    );
  }

  // =====================================================
  // PAGE
  // =====================================================

  return (
    <div className="admin-users-page">

      <div className="admin-users-card">

        {/* HEADER */}

        <div className="admin-users-header">

          <div>
            <p className="admin-label">
              ADMIN PANEL
            </p>

            <h1>
              👥 User Management
            </h1>

            <p className="admin-description">
              Manage users and assign system roles.
            </p>
          </div>

          <button
            className="admin-back-btn"
            onClick={onBack}
          >
            ← Back to Dashboard
          </button>

        </div>

        {/* STATS */}

        <div className="user-stats">

          <div className="user-stat">
            <span>👥</span>
            <div>
              <strong>
                {users.length}
              </strong>
              <small>
                Total Users
              </small>
            </div>
          </div>

          <div className="user-stat">
            <span>👑</span>
            <div>
              <strong>
                {
                  users.filter(
                    (user) =>
                      user.role === "admin"
                  ).length
                }
              </strong>
              <small>
                Admins
              </small>
            </div>
          </div>

          <div className="user-stat">
            <span>💻</span>
            <div>
              <strong>
                {
                  users.filter(
                    (user) =>
                      user.role === "developer"
                  ).length
                }
              </strong>
              <small>
                Developers
              </small>
            </div>
          </div>

          <div className="user-stat">
            <span>👤</span>
            <div>
              <strong>
                {
                  users.filter(
                    (user) =>
                      user.role === "user"
                  ).length
                }
              </strong>
              <small>
                Normal Users
              </small>
            </div>
          </div>

        </div>

        {/* USER TABLE */}

        <div className="users-table-wrapper">

          <table className="users-table">

            <thead>
              <tr>
                <th>ID</th>
                <th>User</th>
                <th>Email</th>
                <th>Current Role</th>
                <th>Change Role</th>
              </tr>
            </thead>

            <tbody>

              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    className="no-users"
                  >
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id}>

                    <td>
                      #{user.id}
                    </td>

                    <td>
                      <div className="user-name-cell">

                        <div className="user-avatar">
                          {user.name
                            ?.charAt(0)
                            .toUpperCase() || "U"}
                        </div>

                        <strong>
                          {user.name}
                        </strong>

                      </div>
                    </td>

                    <td>
                      {user.email}
                    </td>

                    <td>

                      <span
                        className={`role-badge ${user.role}`}
                      >
                        {user.role === "admin" &&
                          "👑 "}
                        {user.role === "developer" &&
                          "💻 "}
                        {user.role === "user" &&
                          "👤 "}

                        {user.role
                          ?.toUpperCase()}
                      </span>

                    </td>

                    <td>

                      <select
                        value={
                          user.role || "user"
                        }
                        disabled={
                          updatingId === user.id
                        }
                        onChange={(e) =>
                          handleRoleChange(
                            user.id,
                            e.target.value
                          )
                        }
                        className="role-select"
                      >

                        <option value="user">
                          User
                        </option>

                        <option value="developer">
                          Developer
                        </option>

                        <option value="admin">
                          Admin
                        </option>

                      </select>

                    </td>

                  </tr>
                ))
              )}

            </tbody>

          </table>

        </div>

        {/* FOOTER */}

        <div className="admin-users-footer">
          🔐 Only administrators can change user roles.
        </div>

      </div>

    </div>
  );
}

export default AdminUsers;