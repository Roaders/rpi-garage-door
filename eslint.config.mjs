import tseslint from 'typescript-eslint';
import prettierRecommended from 'eslint-plugin-prettier/recommended';

export default tseslint.config(
    { ignores: ['**/dist/**', '**/node_modules/**', 'node-red-contrib-garage-door/nodes/**'] },
    tseslint.configs.recommended,
    // Must be last: turns off rules that conflict with prettier and reports prettier differences as errors
    prettierRecommended,
    {
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
);
