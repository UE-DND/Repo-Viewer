import { keyframes } from "@mui/material/styles";

export const fadeAnimation = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

export const scaleInAnimation = keyframes`
  from { opacity: 0; transform: scale(0.9); }
  to { opacity: 1; transform: scale(1); }
`;
