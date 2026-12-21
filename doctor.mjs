import { checkInstallation } from './subtitle-queue.mjs';

try {
    checkInstallation();
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
