import {
  ArrowLeft,
  ArrowRight,
  Mail,
  Lock,
  Eye,
  EyeOff,
  UserRound,
  Code2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./Auth.css";
import { api } from "../services/api";

import ThemeSwitcher from "../components/ThemeSwitcher";
import cglogo from "../assets/cglogo.png";

function Auth({
  onBack,
  onGuest,
  onAuthSuccess,
  googleReturnPage = "home",
  backLabel = "Back to Home",
  theme,
  setTheme,
}) {
  const [isLogin, setIsLogin] = useState(true);
  const [reset,setReset]=useState(false);
  const [sent,setSent]=useState(false);
  const [otp,setOtp]=useState("");
  const [message,setMessage]=useState("");
  const [seconds,setSeconds]=useState(0);
  useEffect(()=>{
    if(seconds<1)return;
    const timer=setTimeout(()=>setSeconds(seconds-1),1000);
    return ()=>clearTimeout(timer);
  },[seconds]);
  function clearStep(){
    setSent(false); setOtp(""); setMessage(""); setError(""); setSeconds(0);
    setPassword(""); setShowPassword(false); setPasswordEditable(false);
  }
  async function requestCode(){
    setBusy(true);setError("");setMessage("");
    try{
      await api("/auth/send-code",{email,purpose:reset?"reset":"signup"});
      setOtp("");setSent(true);setSeconds(60);
      setMessage("Check your inbox and spam folder for instructions. Codes expire in 10 minutes.");
    }catch(e){ setError(e.message); }
    finally{setBusy(false)}
  }
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Keep credential inputs blank and discourage saved browser credentials on entry.
  const [emailEditable, setEmailEditable] = useState(false);
  const [passwordEditable, setPasswordEditable] = useState(false);
  const googleAttempt = useRef(false);
  const switchAuthMode = () => {
    clearStep();setReset(false);
    setIsLogin((v) => !v);
    setFullName("");
    setEmail("");
    setPassword("");
    setError("");
    setEmailEditable(false);
    setPasswordEditable(false);
    setShowPassword(false);
  };

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href),
      code = url.searchParams.get("google_code"),
      googleError = url.searchParams.get("google_error");
    if (!code && !googleError) return;
    url.searchParams.delete("google_code");
    url.searchParams.delete("google_error");
    url.searchParams.delete("google_return");
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
    if (googleError) {
      setError(
        googleError === "not_configured"
          ? "Google sign-in is not configured on this server yet."
          : googleError === "invalid_state"
            ? "Google sign-in expired or could not be verified. Please try again."
            : googleError === "cancelled"
              ? "Google sign-in was cancelled."
              : "Google sign-in could not be completed. Please try again.",
      );
      return;
    }
    if (googleAttempt.current) return;
    googleAttempt.current = true;
    setBusy(true);
    api("/auth/google/exchange", { code })
      .then((result) => {
        sessionStorage.setItem("codeGenieToken", result.token);
        onAuthSuccess(result.user);
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }, [onAuthSuccess]);
  const handleGoogleSignIn = async () => {
    setError("");
    setBusy(true);

    // Save selected theme before Google redirect
    localStorage.setItem("codeGenieTheme", theme);

    const returnPage = googleReturnPage === "codelab" ? "codelab" : "home";

    try {
      const { ready, start } = await api("/auth/google/config");
      if (!ready)
        throw Error(
          "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env, then restart the server.",
        );
      window.location.assign(start + "?return_page=" + returnPage);
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  };
  const handleSubmit = async (e) => {
    e.preventDefault();
    if(busy)return;
    if((reset||!isLogin)&&!sent)return requestCode();
    setBusy(true);
    setError("");
    try {
      if(reset){
        await api("/auth/reset-password",{email,password,code:otp});
        clearStep();setReset(false);setIsLogin(true);
        setMessage("Password updated. Sign in with your new password.");
        return;
      }
      const result = await api(isLogin ? "/auth/login" : "/auth/register", {
        name: fullName, code:otp,
        email,
        password,
      });
      sessionStorage.setItem("codeGenieToken", result.token);
      onAuthSuccess(result.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      {/* =====================================
          AUTH NAVBAR
      ===================================== */}

      <div className="auth-top">
        {/* SAME LOGO AS HOME PAGE */}

        <div className="navbar-brand">
          <img src={cglogo} alt="Code Genie Logo" className="navbar-logo" />

          <span className="navbar-brand-name">
            <span className="brand-code">Code</span>
            <span className="brand-genie">Genie</span>
          </span>
        </div>

        {/* THEME SWITCHER AND BACK BUTTON */}

        <div className="auth-top-actions">
          <ThemeSwitcher theme={theme} setTheme={setTheme} />

          <button className="back-home" onClick={onBack}>
            <ArrowLeft size={17} strokeWidth={1.75} />
            {backLabel}
          </button>
        </div>
      </div>

      {/* =====================================
          AUTH CONTENT
      ===================================== */}

      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-heading">
            <h1>{reset?"Reset password":isLogin ? "Welcome back" : "Create your account"}</h1>

            <p>
              {reset?"Verify your email to choose a new password.":isLogin
                ? "Sign in to access your workspace."
                : "Get started with your development workspace."}
            </p>
          </div>

          {!reset && !sent && <>

          <button
            type="button"
            className="google-btn"
            onClick={handleGoogleSignIn}
            disabled={busy}
          >
            <span>G</span>
            Continue with Google
          </button>

          {/* DIVIDER */}

          <div className="auth-divider">
            <span></span>
            <p>Or continue with email</p>
            <span></span>
          </div>

          </>}

          <form onSubmit={handleSubmit} autoComplete="off">
            {message && <p role="status" style={{marginBottom:15,lineHeight:1.5}}>{message}</p>}
            {error && (
              <p role="alert" className="auth-error">
                {error}
              </p>
            )}

            {!isLogin && (
              <div className="form-group">
                <label>Full Name</label>

                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="auth-email">Email Address</label>

              <div className="auth-input-wrapper">
                <Mail
                  size={18}
                  strokeWidth={1.75}
                  className="auth-input-icon"
                  aria-hidden="true"
                />

                <input
                  id="auth-email"
                  type="email"
                  autoComplete="off"
                  readOnly={sent || !emailEditable}
                  onFocus={() => setEmailEditable(true)}
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            {sent && <div className="form-group">
              <label htmlFor="verification-code">6-digit email code</label>
              <input id="verification-code" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" maxLength={6} required value={otp}
                placeholder="Enter code" onChange={e=>setOtp(e.target.value.replace(/[^0-9]/g,""))}/>
              <div className="forgot-password" style={{display:"flex",justifyContent:"space-between",margin:"10px 0"}}>
                <button type="button" disabled={busy} onClick={clearStep} style={{background:"none",color:"inherit"}}>Change email</button>
                <button type="button" disabled={busy||seconds>0} onClick={requestCode} style={{background:"none",color:"inherit"}}>{seconds?"Resend in "+seconds+"s":"Resend code"}</button>
              </div>
            </div>}
            {(!reset || sent) && <div className="form-group">
              <label htmlFor="auth-password">{reset?"New password":"Password"}</label>

              <div className="auth-input-wrapper password-wrapper">
                <Lock
                  size={18}
                  strokeWidth={1.75}
                  className="auth-input-icon"
                  aria-hidden="true"
                />

                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="off"
                  readOnly={!passwordEditable}
                  onFocus={() => setPasswordEditable(true)}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8} maxLength={200}
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff size={18} strokeWidth={1.75} />
                  ) : (
                    <Eye size={18} strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>}

            {isLogin && !reset && (
              <div className="forgot-password">
                <button
                  type="button"
                  disabled={busy} onClick={()=>{clearStep();setReset(true)}}
                  style={{ background: "none", color: "inherit" }}
                >
                  Forgot Password?
                </button>
              </div>
            )}

            <button type="submit" disabled={busy} className="auth-submit">
              {busy?"Please wait…":reset?(sent?"Update password":"Send reset code"):isLogin?"Sign in":sent?"Verify and create account":"Send verification code"}
            </button>
          </form>

          {/* SWITCH BETWEEN LOGIN AND SIGNUP */}

          <div className="auth-switch">
            <p>
              {reset?"":isLogin ? "Don't have an account?" : "Already have an account?"}

              <button type="button" onClick={reset?()=>{clearStep();setReset(false)}:switchAuthMode} disabled={busy}>
                {reset?"Back to login":isLogin ? "Sign Up" : "Login"}
              </button>
            </p>
          </div>

          {/* GUEST LOGIN */}

          <div className="guest-divider">
            <span>or</span>
          </div>

          <button
            type="button"
            className="guest-btn"
            disabled={busy}
            onClick={onGuest}
          >
            <UserRound size={18} strokeWidth={1.75} />

            <span>Continue as Guest</span>

            <ArrowRight size={17} strokeWidth={1.75} className="guest-arrow" />
          </button>

          <p className="guest-description">
            Try Code Lab without creating an account.
          </p>

          <p className="auth-footer-text">
            By continuing, you agree to our Terms and Privacy Policy.
          </p>
        </div>

        {/* =====================================
            RIGHT SIDE CONTENT
        ===================================== */}

        <div className="auth-side-text">
          <span>Code Genie Workspace</span>

          <h2>
            A workspace built
            <br />
            for developers.
          </h2>

          <p>
            Write and review code, identify potential issues, and manage your
            development projects in one place.
          </p>

          <div className="auth-benefits">
            <div>
              <Code2 size={20} strokeWidth={1.75} />
              <span>Integrated code editor</span>
            </div>

            <div>
              <ShieldCheck size={20} strokeWidth={1.75} />
              <span>Code quality and security checks</span>
            </div>

            <div>
              <Users size={20} strokeWidth={1.75} />
              <span>Dedicated team workspaces</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Auth;