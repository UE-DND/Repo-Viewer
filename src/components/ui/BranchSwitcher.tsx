import { useId } from "react";
import { FormControl, InputLabel, MenuItem, Select } from "@mui/material";
import { useContentContext } from "@/contexts/unified";
import { useI18n } from "@/contexts/I18nContext";

export default function BranchSwitcher() {
  const { t } = useI18n();
  const labelId = useId();
  const { branches, branchLoading, currentBranch, setCurrentBranch } = useContentContext();
  if (branches.length <= 1) {
    return null;
  }

  const label = t("ui.branch.label");
  return (
    <FormControl size="small" sx={{ minWidth: 110, maxWidth: { xs: "42%", sm: 240 } }}>
      <InputLabel id={labelId}>{label}</InputLabel>
      <Select
        labelId={labelId}
        label={label}
        value={currentBranch}
        disabled={branchLoading}
        onChange={(event) => {
          setCurrentBranch(event.target.value);
        }}
        MenuProps={{ slotProps: { paper: { sx: { maxHeight: 320 } } } }}
        sx={{ "& .MuiSelect-select": { overflow: "hidden", textOverflow: "ellipsis" } }}
      >
        {branches.map((branch) => (
          <MenuItem key={branch} value={branch}>
            {branch}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
