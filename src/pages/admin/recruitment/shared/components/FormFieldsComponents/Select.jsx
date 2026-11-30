import React from "react";
import { inputCls } from "../../constants";
const Select = React.memo(function Select({
  value,
  onChange,
  options = [],
  placeholder,
  disabled,
  name
}) {
  return <select name={name} value={value ?? ""} onChange={onChange} disabled={disabled} className={`${inputCls} ${disabled ? "bg-gray-50 cursor-default" : "bg-white cursor-pointer"}`} style={{
    fontFamily: "inherit"
  }}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((option) => {
        const isOptionObject = option !== null && typeof option === "object";
        const optionValue = isOptionObject ? option.value ?? "" : option ?? "";
        const optionLabel = isOptionObject ? option.label ?? optionValue : optionValue;
        return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
      })}
    </select>;
});
export { Select };
