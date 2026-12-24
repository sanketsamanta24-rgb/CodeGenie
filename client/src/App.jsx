import TeamHub from "./pages/TeamHub";
import TeamReader from "./pages/TeamReader";
import {
  Check,
  ArrowRight,
  TriangleAlert,
  CircleCheck
} from "lucide-react";
import { useState, useEffect } from "react";
import "./App.css";
import { api } from "./services/api";
import FeatureIcon from "./components/FeatureIcon";

import Auth from "./pages/Auth";
import CodeLab from "./pages/CodeLab";
import WorkspaceSetup from "./pages/WorkspaceSetup";
import Dashboard from "./pages/Dashboard";
import ThemeSwitcher from "./components/ThemeSwitcher";
import PWAControls from "./components/PWAControls";

import cglogo from "./assets/cglogo.png";

// Why Use Code Genie features
const whyFeatures = [
  {
    icon: "ai",
    title: "AI-Powered Code Review",
    description: "Improve your code with intelligent AI feedback."
  },
  {
    icon: "bug",
    title: "Instant Bug Detection",
    description: "Find errors before they become bigger problems."
  },
  {
    icon: "shield",
    title: "Better Code Security",
    description: "Identify security risks and improve protection."
  },
  {
    icon: "users",
    title: "Team Collaboration",
    description: "Share feedback and collaborate with your team."
  }
];

// All original features
const features = [
  {
    icon: "user",
    title: "User Authentication",
    description: "Secure login and registration for developers."
  },
  {
    icon: "git",
    title: "Git Repository Integration",
    description: "Connect and manage your GitHub repositories."
  },
  {
    icon: "pull",
    title: "Pull Requests",
    description: "Review and manage code changes before merging."
  },
  {
    icon: "commit",
    title: "Code Commits",
    description: "Track code updates and development history."
  },
  {
    icon: "users",
    title: "Team Collaboration",
    description: "Work together with your developers in one place."
  },
  {
    icon: "comment",
    title: "Code Comments",
    description: "Discuss code and share feedback with your team."
  },
  {
    icon: "ai",
    title: "AI Code Review",
    description: "Get intelligent feedback and suggestions on your code."
  },
  {
    icon: "bug",
    title: "Bug Detection",
    description: "Identify errors and potential problems in your code."
  },
  {
    icon: "shield",
    title: "Security Suggestions",
    description: "Discover security risks and learn how to fix them."
  },
  {
    icon: "chart",
    title: "Code Quality Score",
    description: "Understand and improve the quality of your code."
  },
  {
    icon: "doc",
    title: "AI Documentation",
    description: "Generate clear technical documentation automatically."
  }
];

// How It Works steps
const steps = [
  {
    number: "01",
    icon: "link",
    title: "Connect Your Repository",
    description:
      "Connect your GitHub repository and bring your development projects into Code Genie."
  },
  {
    number: "02",
    icon: "ai",
    title: "Let AI Analyse Your Code",
    description:
      "Our AI reviews your code, detects bugs, identifies security risks and suggests improvements."
  },
  {
    number: "03",
    icon: "rocket",
    title: "Improve and Collaborate",
    description:
      "Discuss code changes, review suggestions and collaborate with your development team."
  }
];

function App() {
  const [opened,setOpened]=useState(null);

  // ==========================================
  // PAGE NAVIGATION WITH BROWSER HISTORY
  // ==========================================

  const [currentPage, setCurrentPage] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const signedIn = Boolean(sessionStorage.getItem("codeGenieToken"));
    const hasInvite = params.has("invite") || params.has("workspace_invite");
    const savedPage = hasInvite
      ? (signedIn ? "workspace" : "auth")
      : (params.has("google_code") || params.has("google_error") ? "auth" : window.history.state?.codeGeniePage || "home");

    if(signedIn && savedPage==="codelab")return "dashboard";
    return !signedIn &&
      ["workspace", "dashboard"].includes(savedPage)
      ? "home"
      : savedPage;
  });

  const [authReturnPage, setAuthReturnPage] = useState(
    () => window.history.state?.authReturnPage ||
      ((new URLSearchParams(window.location.search).has("invite") || new URLSearchParams(window.location.search).has("workspace_invite")) ? "workspace" : (new URLSearchParams(window.location.search).get("google_return") === "codelab" ? "codelab" : "home"))
  );

  const [user, setUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem("codeGenieUser") || "null"); }
    catch { return null; }
  });

  const [workspaceData, setWorkspaceData] = useState(() => {
    try {
      return JSON.parse(
        sessionStorage.getItem("codeGenieWorkspace") || "null"
      );
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!sessionStorage.getItem("codeGenieToken")) return;
    api("/auth/me").then(({ user }) => {
  setUser(previous => ({
    ...user,
    picture: user.picture ||
      (previous?.email === user.email
        ? previous?.picture
        : "") || ""
  }));
}).catch(() => {
      sessionStorage.removeItem("codeGenieToken"); sessionStorage.removeItem("codeGenieSignedIn"); sessionStorage.removeItem("codeGenieUser"); setOpened(null);setUser(null);
      setCurrentPage(p=>["dashboard","workspace"].includes(p)?"home":p);
    });
  }, []);

  // ==========================================
  // CHROME BACK BUTTON SUPPORT
  // ==========================================

  useEffect(() => {

    if (window.history.state?.codeGeniePage !== currentPage) {
      window.history.replaceState(
        {
          ...window.history.state,
          codeGeniePage: currentPage
        },
        ""
      );
    }

    const handleBrowserHistory = (event) => {

      const previousPage =
        event.state?.codeGeniePage || "home";

      const signedIn =
        Boolean(sessionStorage.getItem("codeGenieToken"));

      // Prevent returning to a signed-out dashboard
      if (
        !signedIn &&
        ["workspace", "dashboard"].includes(previousPage)
      ) {
        window.history.replaceState(
          {
            ...event.state,
            codeGeniePage: "home"
          },
          ""
        );

        setCurrentPage("home");
        return;
      }

      setAuthReturnPage(
        event.state?.authReturnPage || "home"
      );

      setCurrentPage(previousPage==="codelab"&&signedIn?"dashboard":previousPage);
    };

    window.addEventListener(
      "popstate",
      handleBrowserHistory
    );

    return () => {
      window.removeEventListener(
        "popstate",
        handleBrowserHistory
      );
    };

  }, []);

  // Navigate to another page and save history
  const navigateTo = (page, extraState = {}) => {

    if (page === currentPage) return;

    window.history.pushState(
      {
        ...window.history.state,
        codeGeniePage: page,
        ...extraState
      },
      ""
    );

    setCurrentPage(page);
  };

  // ==========================================
  // THEME SELECTION
  // ==========================================

 

// ==========================================
// THEME SELECTION
// ==========================================

// Default appearance = Dark
const [theme, setTheme] = useState(() => {
  const savedTheme = localStorage.getItem("codeGenieTheme");

  return ["default", "light", "dark"].includes(savedTheme)
    ? savedTheme
    : "default";
});

useEffect(() => {
  localStorage.setItem("codeGenieTheme", theme);

  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute(
      "content",
      theme !== "light" ? "#0d1117" : "#ffffff"
    );
}, [theme]);

const appliedTheme =
  theme === "default" ? "dark" : theme;


  // ==========================================
  // AUTHENTICATION NAVIGATION
  // ==========================================

  const openAuth = (returnPage = "home") => {

    setAuthReturnPage(returnPage);

    navigateTo("auth", {
      authReturnPage: returnPage
    });

  };

  // Authentication success
  const handleAuthSuccess = (userData = {}) => {
   const nextUser = {
  name: userData.name || "Code Genie User",
  email: userData.email || "user@example.com",
  picture: userData.picture || ""
};
    setOpened(null);setUser(nextUser);
    sessionStorage.setItem("codeGenieUser", JSON.stringify(nextUser));
    sessionStorage.setItem("codeGenieSignedIn", "yes");
    navigateTo("workspace");
  };

  // ==========================================
  // WORKSPACE NAVIGATION
  // ==========================================

  const handleWorkspaceComplete = (data) => {

    setWorkspaceData(data);

    sessionStorage.setItem(
      "codeGenieWorkspace",
      JSON.stringify(data)
    );

    navigateTo("dashboard");

  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = () => {
    api("/auth/logout", {}).catch(() => {});
    sessionStorage.removeItem("codeGenieToken");

    sessionStorage.removeItem("codeGenieSignedIn");
    sessionStorage.removeItem("codeGenieWorkspace");
    sessionStorage.removeItem("codeGenieUser");

    setWorkspaceData(null);
    setOpened(null);setUser(null);

    window.history.replaceState(
      {
        ...window.history.state,
        codeGeniePage: "home"
      },
      ""
    );

    setCurrentPage("home");

  };

  // ==========================================
  // WHY USE CODE GENIE ANIMATION
  // ==========================================

  useEffect(() => {

    if (currentPage !== "home") {
      return;
    }

    const cards =
      document.querySelectorAll(".why-item");

    if (!("IntersectionObserver" in window)) {

      cards.forEach((card) => {
        card.classList.add("show");
      });

      return;
    }

    const observer = new IntersectionObserver(

      (entries) => {

        entries.forEach((entry) => {

          if (entry.isIntersecting) {

            entry.target.classList.add("show");

            observer.unobserve(entry.target);

          }

        });

      },

      {
        threshold: 0.15
      }

    );

    cards.forEach((card) => {
      observer.observe(card);
    });

    return () => observer.disconnect();

  }, [currentPage]);

  return (

    <div className={`app theme-${appliedTheme}`}>

      {/* ======================================
          AUTH PAGE
      ====================================== */}

      {currentPage === "auth" ? (

        <Auth

          theme={theme}
          setTheme={setTheme}

          onBack={() => window.history.back()}

          backLabel={
            authReturnPage === "codelab"
              ? "Back to Code Lab"
              : "Back to Home"
          }

          onGuest={() => { if(sessionStorage.getItem("codeGenieToken")) api("/auth/logout", {}).catch(()=>{}); sessionStorage.removeItem("codeGenieToken"); sessionStorage.removeItem("codeGenieSignedIn"); sessionStorage.removeItem("codeGenieUser"); sessionStorage.removeItem("codeGenieWorkspace"); setOpened(null);setUser(null); setWorkspaceData(null); navigateTo("codelab"); }}

          onAuthSuccess={handleAuthSuccess}
          googleReturnPage={authReturnPage}

        />

      ) : currentPage === "workspace" ? (

        /* ======================================
            WORKSPACE PAGE
        ====================================== */

        <WorkspaceSetup

          theme={theme}
          setTheme={setTheme}

          onComplete={handleWorkspaceComplete}

        />

      ) : currentPage === "codelab" ? (

        /* ======================================
            CODE LAB PAGE
        ====================================== */

        opened?.shared && (opened.permission==="view" || opened.branchState==="pending") ?
        <TeamReader opened={opened} onBackToDashboard={()=>{setOpened(null);navigateTo("dashboard")}}/> :
        <CodeLab
          key={opened ? `${opened.id}:${opened.workspaceId || "personal"}` : user?.email || 'guest'}
          opened={opened}
          workspaceData={workspaceData}
          theme={theme}
          setTheme={setTheme}
          isAuthenticated={Boolean(user && sessionStorage.getItem("codeGenieToken"))}
          user={user}
          onLogin={() => openAuth("codelab")}
          onBackToDashboard={() => {setOpened(null);navigateTo(user?"dashboard":"home")}}
        />

      ) : currentPage === "dashboard" ? (

        /* ======================================
            DASHBOARD PAGE
        ====================================== */

        workspaceData?.type==="Team" ?
        <TeamHub key={workspaceData.id} workspaceData={workspaceData} user={user} theme={theme} setTheme={setTheme}
          onLogout={handleLogout} onSwitch={handleWorkspaceComplete}
          onOpenCodeLab={item=>{setOpened(item);navigateTo("codelab")}}/> :
        <Dashboard
          onSwitch={handleWorkspaceComplete}

          workspaceData={workspaceData}
          user={user}
          theme={theme}
          setTheme={setTheme}
          onOpenCodeLab={(item) => {setOpened(item?.project?item:null);navigateTo("codelab")}}
          onProfile={(name)=>{const updated={...user,name};setUser(updated);sessionStorage.setItem("codeGenieUser",JSON.stringify(updated))}}
          onLogout={handleLogout}
        />

      ) : (

        /* ======================================
            HOME PAGE
        ====================================== */

        <>

          {/* ======================================
              NAVBAR
          ====================================== */}

          <header className="site-header">

            <nav className="navbar">

              {/* Logo */}

              <a
                href="#home"
                className="navbar-brand"
              >

                <img
                  src={cglogo}
                  alt="Code Genie Logo"
                  className="navbar-logo"
                />

                <span className="navbar-brand-name">

                  <span className="brand-code">
                    Code
                  </span>

                  <span className="brand-genie">
                    Genie
                  </span>

                </span>

              </a>

              {/* Navigation Links */}

              <div className="nav-links">

                <a href="#features">
                  Features
                </a>

                <a href="#about">
                  About
                </a>

                <a href="#docs">
                  Docs
                </a>

              </div>

              {/* Navigation Buttons */}

              <div className="nav-buttons">

                <ThemeSwitcher
                  theme={theme}
                  setTheme={setTheme}
                />

                <button
                  className="login-btn"
                  onClick={() => openAuth("home")}
                >
                  Login
                </button>

                <button
                  className="get-started-btn"
                  onClick={() => openAuth("home")}
                >
                  Get Started
                </button>

              </div>

            </nav>

          </header>

          {/* ======================================
              HERO SECTION
              LEFT + RIGHT
          ====================================== */}

          <section
            className="hero"
            id="home"
          >

            {/* LEFT SIDE */}

            <div className="hero-content cg-slide-up">

              <span className="hero-tag">
                AI-POWERED DEVELOPER PLATFORM
              </span>

              <h1>

                Write Better Code.

                <br />

                Build Smarter.

                <br />

                <span>
                  Together.
                </span>

              </h1>

              <p>
                Your intelligent coding partner for reviewing
                code, detecting bugs, improving security and
                collaborating with your development team.
              </p>

              {/* Hero Buttons */}

              <div className="hero-buttons">

                <button
  className="primary-btn"
  onClick={() => openAuth("home")}
>
  Get Started Free
  <ArrowRight size={18} strokeWidth={1.75} />
</button>

                <a
                  href="#features"
                  className="secondary-btn"
                >
                  Explore Features
                </a>

              </div>

              {/* Hero Highlights */}

<div className="hero-info">

  <span>
    <Check size={16} strokeWidth={2} />
    AI Code Review
  </span>

  <span>
    <Check size={16} strokeWidth={2} />
    Bug Detection
  </span>

  <span>
    <Check size={16} strokeWidth={2} />
    Team Collaboration
  </span>

</div>
</div>

            {/* ======================================
                RIGHT SIDE - AI CODE REVIEW
            ====================================== */}

            <div id="review-preview" className="review-card cg-slide-left">

              {/* Review Header */}

              <div className="review-header">

                <div>

                  <h3>
                    AI Code Review
                  </h3>

                  <span>
                    Sample review · auth.js
                  </span>

                </div>

                <span className="status">
                  Completed
                </span>

              </div>

              {/* Code Preview */}

              <div className="code-preview">

                <div className="code-top">

                  <span>
                    auth.js
                  </span>

                  <span>
                    JavaScript
                  </span>

                </div>

                <pre>
                  <code>{`function login(user) {
  const data = user.email;

  return authenticate(data);
}`}</code>
                </pre>

              </div>

              {/* Potential Issue */}

              <div className="issue-box">

                <div className="issue-title">
  <TriangleAlert size={16} strokeWidth={1.75} />
  Potential Issue
</div>

                <p>
                  Missing input validation may cause
                  unexpected behaviour.
                </p>

              </div>

              {/* AI Suggestion */}

              <div className="suggestion-box">

               <div className="suggestion-title">
  <CircleCheck size={16} strokeWidth={1.75} />
  AI Suggestion
</div>

                <p>
                  Add input validation before processing
                  user credentials.
                </p>

              </div>

              {/* Code Quality Score */}

              <div className="quality-section">

                <div>

                  <span>
                    Code Quality Score
                  </span>

                  <p>
                    Good quality
                  </p>

                </div>

                <strong>
                  86<span>/100</span>
                </strong>

              </div>

              <div className="quality-progress">

                <div className="quality-progress-fill"></div>

              </div>

            </div>

          </section>

          {/* ======================================
              WHY USE CODE GENIE?
              BELOW HERO SECTION
          ====================================== */}

          <section
            className="why-section"
            id="why"
          >

            <div className="section-container">

              {/* Section Heading */}

              <div className="why-section-heading">

                <span className="why-tag">
                  WHY CHOOSE US
                </span>

                <h2>
                  Why Use <span>Code Genie?</span>
                </h2>

                <p>
                  Your smarter partner for better development.
                  Discover how Code Genie helps you write,
                  review and improve code more efficiently.
                </p>

              </div>

              {/* Four Feature Cards */}

              <div className="why-grid">

                {whyFeatures.map((feature, index) => (

                  <div
                    className={`why-item delay-${index + 1}`}
                    key={feature.title}
                  >

                    <div className="why-icon">
                      <FeatureIcon name={feature.icon} />
                    </div>

                    <h3>
                      {feature.title}
                    </h3>

                    <p>
                      {feature.description}
                    </p>

                    <span className="why-check" aria-hidden="true">
  <Check size={16} strokeWidth={2} />
</span>
                  </div>

                ))}

              </div>

              {/* Bottom Text */}

              <div className="why-footer">

                <span><FeatureIcon name="ai" /></span>

                <p>
                  Build smarter. Code better. Grow together.
                </p>

              </div>

            </div>

          </section>

          {/* ======================================
              FEATURES SECTION
          ====================================== */}

          <section
            className="features-section"
            id="features"
          >

            <div className="section-container">

              <div className="section-heading">

                <span className="hero-tag">
                  OUR FEATURES
                </span>

                <h2>
                  Everything You Need to
                  <br />
                  <span>Build Better Software</span>
                </h2>

                <p>
                  From writing code to collaborating with your
                  team, Code Genie makes your development
                  workflow smarter.
                </p>

              </div>

              <div className="features-grid">

                {features.map((feature) => (

                  <div
                    className="feature-card"
                    key={feature.title}
                  >

                    <div className="feature-icon">
                      <FeatureIcon name={feature.icon} />
                    </div>

                    <h3>
                      {feature.title}
                    </h3>

                    <p>
                      {feature.description}
                    </p>

                  </div>

                ))}

              </div>

            </div>

          </section>

          {/* ======================================
              HOW IT WORKS
          ====================================== */}

          <section
            className="how-section"
            id="about"
          >

            <div className="section-container">

              <div className="section-heading">

                <span className="hero-tag">
                  HOW IT WORKS
                </span>

                <h2>
                  Get Started in
                  <br />
                  <span>Three Simple Steps</span>
                </h2>

                <p>
                  A smarter way to review code,
                  find problems and work together
                  with your development team.
                </p>

              </div>

              <div className="steps-container">

                {steps.map((step) => (

                  <div
                    className="step-card"
                    key={step.number}
                  >

                    <div className="step-number">
                      {step.number}
                    </div>

                    <div className="step-icon">
                      <FeatureIcon name={step.icon} />
                    </div>

                    <h3>
                      {step.title}
                    </h3>

                    <p>
                      {step.description}
                    </p>

                  </div>

                ))}

              </div>

            </div>

          </section>

          {/* ======================================
              CALL TO ACTION
          ====================================== */}

          <section className="cta-section">

            <div className="cta-content">

              <span className="cta-tag">
                START BUILDING SMARTER
              </span>

              <h2>
                Ready to Make Your
                <br />
                Code Better?
              </h2>

              <p>
                Bring your code, AI-powered reviews
                and team collaboration together
                with Code Genie.
              </p>

              <button
  className="cta-button"
  onClick={() => openAuth("home")}
>
  Get Started for Free
  <ArrowRight size={18} strokeWidth={1.75} />
</button>

            </div>

          </section>

          {/* ======================================
              FOOTER
          ====================================== */}

          <section id="docs" className="section-container cg-help">
            <h2>Code Genie guide</h2>
            {[
              ["How do I start a project?", "Sign in, choose Personal Workspace, then open My files. Create a project or import a ZIP. Open Code Lab and wait for Workspace saved before leaving."],
              ["How do I run a program?", "For HTML, CSS or JavaScript, try a browser preview. For a Python program, choose Python and enter any input before Run. The project terminal runs Node projects in the browser."],
              ["Where can I find my review?", "Open a file and choose Analyze. The panel names the review engine. Local checks can miss logic errors. Read any suggested fix before applying it and run the program again."],
              ["How do I join a team?", "Sign in with the invited address and paste the invitation code into Join a Workspace. If approval is required, wait for an Owner or Admin to approve and press Continue again."],
              ["What should I do if a save fails?", "Export a ZIP first. Check the server, then use Retry save. If another version exists, compare it with your backup before replacing any work."],
            ].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            <div id="support"><h3>Contact and support</h3>
              <p>For account help, reply to a verification email from Code Genie. For project access, contact the workspace owner. Never send a password, verification code or API key.</p>
            </div>
          </section>

          <footer
            className="footer"
          >

            <div className="section-container">

              <div className="footer-content">

                {/* Footer Brand */}

                <div className="footer-brand">

                  <div className="footer-logo-brand">

                    <img
                      src={cglogo}
                      alt="Code Genie"
                      className="footer-cg-logo"
                    />

                    <span className="footer-brand-name">

                      <span className="brand-code">
                        Code
                      </span>

                      <span className="brand-genie">
                        Genie
                      </span>

                    </span>

                  </div>

                  <p>
                    Your intelligent coding partner.
                    Write better code, detect bugs
                    and collaborate smarter.
                  </p>

                </div>

                {/* Platform Links */}

                <div className="footer-links">

                  <h4>Platform</h4>

                  <a href="#features">
                    Features
                  </a>

                  <a href="#about">
                    How It Works
                  </a>

                  <a href="#review-preview">
                    AI Code Review
                  </a>

                </div>

                {/* Resources */}

                <div className="footer-links">

                  <h4>Resources</h4>

                  <a href="#docs">
                    Documentation
                  </a>

                  <a href="#why">
                    About Us
                  </a>

                  <a href="#support">
                    Contact
                  </a>

                </div>

                {/* Connect */}

                <div className="footer-links">

                  <h4>Connect</h4>

                  <a
                    href="https://github.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    GitHub
                  </a>

                  <a href="#home">
                    Back to top
                  </a>

                  <a href="#support">
                    Support
                  </a>

                </div>

              </div>

              {/* Footer Bottom */}

              <div className="footer-bottom">

                <p>
                  © {new Date().getFullYear()} Code Genie.
                  All rights reserved.
                </p>

                <p>
                  Built for developers,
                  powered by intelligence.
                </p>

              </div>

            </div>

          </footer>

        </>

      )}

      <PWAControls />
    </div>

  );

}

export default App;