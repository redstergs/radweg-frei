export const validDeliveryMode=mode=>["test","production","disabled"].includes(mode);
export function effectiveDeliveryMode(configured,stored){
 // Deployment-level emergency stop always wins.
 if(configured==="disabled"||!validDeliveryMode(configured))return "disabled";
 if(stored==null)return configured;
 return validDeliveryMode(stored)?stored:"disabled";
}
