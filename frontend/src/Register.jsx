import { useState } from "react";
import axios from "axios";
import API_URL from "./api";

function Register({ onBackToLogin }) {
  // =========================
  // FORM STATES
  // =========================

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);

  // =========================
  // REGISTER
  // =========================

  const handleRegister = async () => {
    // Empty validation

    if (name.trim() === "") {
      alert("⚠️ Please enter your name.");
      return;
    }

    if (email.trim() === "") {
      alert("⚠️ Please enter your email.");
      return;
    }

    if (password.trim() === "") {
      alert("⚠️ Please enter your password.");
      return;
    }

    if (confirmPassword.trim() === "") {
      alert("⚠️ Please confirm your password.");
      return;
    }

    // Email validation

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email.trim())) {
      alert("⚠️ Please enter a valid email address.");
      return;
    }

    // Password match

    if (password !== confirmPassword) {
      alert("❌ Passwords do not match.");
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post(
        `${API_URL}/register`,
        {
          name: name.trim(),
          email: email.trim(),
          password: password,
        }
      );

      console.log("✅ Register response:", response.data);

      alert(
        "✅ Registration successful!\n\nYou can now login."
      );

      // Clear form

      setName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");

      // Go back to login

      if (onBackToLogin) {
        onBackToLogin();
      }
    } catch (error) {
      console.error("❌ Registration Error:", error);

      if (error.response) {
        alert(
          "❌ " +
            (error.response.data.message ||
              "Registration failed.")
        );
      } else {
        alert(
          "❌ Cannot connect to backend.\n\nMake sure server.js is running on port 5000."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  // =========================
  // UI
  // =========================

  return (
    <div className="login-page">

      <div className="login-card register-card">

        {/* ICON */}

        <div className="login-icon">
          🐞
        </div>

        {/* TITLE */}

        <h1>Create Account</h1>

        <p className="login-subtitle">
          Join AI Bug Tracking System
        </p>

        {/* FORM */}

        <div className="login-form">

          {/* NAME */}

          <div className="form-row">

            <label>Full Name</label>

            <input
              type="text"
              placeholder="Enter your name"
              value={name}
              onChange={(e) =>
                setName(e.target.value)
              }
            />

          </div>

          {/* EMAIL */}

          <div className="form-row">

            <label>Email Address</label>

            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) =>
                setEmail(e.target.value)
              }
            />

          </div>

          {/* PASSWORD */}

          <div className="form-row">

            <label>Password</label>

            <div className="password-box">

              <input
                type={
                  showPassword
                    ? "text"
                    : "password"
                }
                placeholder="Enter your password"
                value={password}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() =>
                  setShowPassword(!showPassword)
                }
              >
                {showPassword ? "🙈" : "👁️"}
              </button>

            </div>

          </div>

          {/* CONFIRM PASSWORD */}

          <div className="form-row">

            <label>Confirm Password</label>

            <div className="password-box">

              <input
                type={
                  showConfirmPassword
                    ? "text"
                    : "password"
                }
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(e) =>
                  setConfirmPassword(
                    e.target.value
                  )
                }
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() =>
                  setShowConfirmPassword(
                    !showConfirmPassword
                  )
                }
              >
                {showConfirmPassword
                  ? "🙈"
                  : "👁️"}
              </button>

            </div>

          </div>

          {/* REGISTER BUTTON */}

          <button
            type="button"
            className="login-btn"
            onClick={handleRegister}
            disabled={loading}
          >
            {loading
              ? "Creating Account..."
              : "📝 Create Account →"}
          </button>
<br></br>
          {/* BACK TO LOGIN */}

          <button
            type="button"
            className="register-link"
            onClick={onBackToLogin}
          >
            ← Already have an account? Login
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

export default Register;