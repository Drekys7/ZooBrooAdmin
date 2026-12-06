import { setGlobalOptions } from "firebase-functions/v2";
import { onCall, type CallableRequest } from "firebase-functions/v2/https";
import * as handlers from "./handlers";
import { publishMap as publish } from "./publish";
import { adminServices } from "./services";

// Firestore and Storage of the project live in europe-west3 (Frankfurt); the functions run next to them.
setGlobalOptions({ region: "europe-west3", maxInstances: 10 });

const services = () => adminServices();

function caller(request: CallableRequest): handlers.Caller {
  if (!request.auth) return null;
  return {
    uid: request.auth.uid,
    email: typeof request.auth.token.email === "string" ? request.auth.token.email : null,
    platformAdmin: request.auth.token.platformAdmin === true,
  };
}

export const createZoo = onCall((request) => handlers.createZoo(services(), caller(request), request.data));
export const createInvite = onCall((request) => handlers.createInvite(services(), caller(request), request.data));
export const describeInvite = onCall((request) => handlers.describeInvite(services(), request.data));
export const acceptInvite = onCall((request) => handlers.acceptInvite(services(), caller(request), request.data));
// Cutting the tiles of an 8000 px map needs memory and time; later versions reuse them.
export const publishMap = onCall({ memory: "2GiB", cpu: 2, timeoutSeconds: 540 }, (request) => publish(services(), caller(request), request.data));
