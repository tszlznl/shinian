import { mount } from "nsh";
import { NativeStoreClient } from "./src/services/nativeStore";
import { createShinianStore } from "./src/state/store";
import { ShinianApp } from "./src/AppRoot";

const client = NativeStoreClient.openDefault();
const store = createShinianStore(client);

mount(() => <ShinianApp store={store} enableDesktopShell />);
