export function createSessionState(){let current=null,ready=false;const listeners=new Set();return {get user(){return current;},get ready(){return ready;},set(user){current=user;ready=true;for(const listener of listeners)listener(current);},subscribe(listener){listeners.add(listener);if(ready)listener(current);return ()=>listeners.delete(listener);}};}
export const session=createSessionState();
