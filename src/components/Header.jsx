import { useContext, useState, useEffect } from "react";
import {
  Box, Avatar, AppBar, Toolbar, IconButton, Typography, Button, ButtonBase,
  useMediaQuery, Menu, MenuItem, Chip, Snackbar, Alert
} from "@mui/material";
import MenuIcon from '@mui/icons-material/Menu';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { useTheme } from "@mui/material/styles";
import { useLocation, useNavigate } from "react-router-dom";
import { signInWithGoogle, logout } from "../utils/auth";
import { AuthContext } from "../utils/authContext";

export default function Header() {
  const { user, isAdmin, isEmulatorMode } = useContext(AuthContext);
  const [anchorEl, setAnchorEl] = useState(null);
  const [loginError, setLoginError] = useState("");
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true });
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setAnchorEl(null); // Close menu on route change
  }, [location.pathname]);

  const handleMenuOpen = (event) => setAnchorEl(event.currentTarget);
  const handleMenuClose = () => setAnchorEl(null);
  const handleLogin = async () => {
    setLoginError("");
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error("Popup login failed:", error);
      if (error.code === "auth/unauthorized-domain") {
        setLoginError("Login is not enabled for this site yet. The site owner must add this domain in Firebase Authentication settings.");
      } else if (error.code !== "auth/popup-closed-by-user") {
        setLoginError(`Login failed (${error.code || "unknown error"}). Please try again.`);
      }
    }
  };

  const handleLogout = async () => {
    handleMenuClose();
    try {
      await logout();
    } catch (error) {
      console.error("Logout failed:", error);
      setLoginError("Logout failed. Please try again.");
    }
  };

  const isMenuOpen = Boolean(anchorEl);
  const roleLabel = isAdmin ? (isEmulatorMode ? "Emulator Admin" : "Admin") : "Overview only";
  const roleIcon = isAdmin ? <AdminPanelSettingsIcon /> : <VisibilityIcon />;

  return (
    <>
      {/* The AppBar must be a direct child of the full-height layout box for position: sticky to work. */}
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          top: 0,
          zIndex: 30,
          color: 'text.primary',
          background: 'rgba(255, 255, 255, 0.92)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid rgba(15,23,42,0.08)',
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between', minHeight: { xs: 60, md: 68 } }}>
          <Box display="flex" alignItems="center" sx={{ flexGrow: 1, minWidth: 0 }}>
            <ButtonBase
              onClick={() => navigate("/")}
              aria-label="Go to Overview"
              sx={{ borderRadius: '50%', mr: 1.5, flexShrink: 0 }}
            >
              <Avatar
                src="/logo192.png"
                alt="Silent Analytics logo"
                sx={{
                  width: 42,
                  height: 42,
                  border: '1px solid rgba(15,23,42,0.1)',
                  boxShadow: '0 8px 20px rgba(15,23,42,0.1)',
                }}
              />
            </ButtonBase>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" noWrap sx={{ fontWeight: 900, lineHeight: 1.1, color: 'text.primary' }}>
                Silent Analytics
              </Typography>
              <Typography variant="caption" noWrap sx={{ display: { xs: 'none', sm: 'block' }, color: 'text.secondary', fontWeight: 650 }}>
                Extraction analytics workspace
              </Typography>
            </Box>
          </Box>

          {user ? (
            isMobile ? (
              <>
                <IconButton edge="end" color="primary" onClick={handleMenuOpen} aria-label="Open account menu">
                  <MenuIcon />
                </IconButton>
                <Menu
                  anchorEl={anchorEl}
                  open={isMenuOpen}
                  onClose={handleMenuClose}
                  anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                  keepMounted
                >
                  <MenuItem disabled>{user.displayName} ({roleLabel})</MenuItem>
                  <MenuItem onClick={handleLogout}>
                    <LogoutIcon sx={{ mr: 1 }} /> Logout
                  </MenuItem>
                </Menu>
              </>
            ) : (
              <>
                <Typography variant="body2" sx={{ mr: 1.5, maxWidth: 280, color: 'text.secondary', fontWeight: 650 }} noWrap>
                  {user.displayName}
                </Typography>
                <Chip
                  icon={roleIcon}
                  label={roleLabel}
                  size="small"
                  sx={{
                    mr: 2,
                    color: isAdmin ? 'secondary.dark' : 'primary.dark',
                    backgroundColor: isAdmin ? 'secondary.light' : 'primary.light',
                    border: '1px solid rgba(15,23,42,0.08)',
                    '& .MuiChip-icon': { color: 'inherit' },
                  }}
                />
                <Button variant="outlined" size="small" color="primary" onClick={handleLogout} startIcon={<LogoutIcon />}>
                  Logout
                </Button>
              </>
            )
          ) : (
            <Button variant="contained" size="small" color="primary" onClick={handleLogin} startIcon={<LoginIcon />}>
              Login
            </Button>
          )}
        </Toolbar>
      </AppBar>
      <Snackbar open={Boolean(loginError)} autoHideDuration={10000} onClose={() => setLoginError("")}>
        <Alert severity="error" onClose={() => setLoginError("")} sx={{ width: "100%" }}>
          {loginError}
        </Alert>
      </Snackbar>
    </>
  );
}
