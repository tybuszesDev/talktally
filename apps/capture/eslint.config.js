import { web } from '@talktally/config/eslint';

export default [...web({ tsconfigRootDir: import.meta.dirname })];
