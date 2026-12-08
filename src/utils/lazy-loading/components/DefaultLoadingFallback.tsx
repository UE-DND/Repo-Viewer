import { CircularProgress, Box } from "@mui/material";

export const DefaultLoadingFallback = () => (
  <Box
    sx={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "300px",
      gap: 2,
      py: 4,
    }}
  >
    <CircularProgress size={40} />
  </Box>
);
