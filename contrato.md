# Contrato de corrección de linters

**Baseline — 18/11/2026.** Ejecuté las cuatro etapas por separado para recopilar el informe completo.

| Etapa | Resultado |
|---|---|
| JS | Falla: 209 errores en 18 archivos: 205 `no-unused-vars`, 2 `no-misleading-character-class`, 1 `no-useless-assignment`, 1 `no-undef`. |
| CSS | Código 0; 5257 advertencias Stylelint: 3896 números mágicos, 694 colores literales, 342 `!important`, 161 selectores largos, 109 selectores complejos, 47 variables tardías, 6 declaraciones duplicadas, 1 propiedad obsoleta y 1 sobrescritura de shorthand. Auditorías: 275 valores compartidos, 174 colores repetidos y 47 avisos de orden por componente. |
| HTML | Código 0; 2 avisos `prefer-native-element` en `index.html` (líneas 801 y 974). La generación no produjo cambios. |
| Markdown | Correcto: 0 incidencias. |

**Cobertura:** Los `.mjs` de configuración quedan fuera de ESLint por decisión de alcance. Se corrigieron las rutas de los overrides BEM de Stylelint para `mini-player/`, `mobile/` y `player/`. El baseline CSS global es anterior a activar esos overrides; la reejecución de los 10 archivos no encontró hallazgos BEM nuevos.

**Reejecución BEM:** Stylelint sobre los 10 archivos afectados terminó con 0 errores y 571 advertencias de otras reglas: 365 números mágicos, 113 colores literales, 42 `!important`, 37 selectores largos, 8 selectores complejos, 4 declaraciones duplicadas y 2 variables tardías. No encontró infracciones `selector-class-pattern`. Estas advertencias ya están dentro del baseline CSS global; no se suman otra vez.

## Tandas acordadas

1. **Cobertura (completa):** rutas BEM corregidas; los 10 archivos fueron revalidados y no presentan infracciones de nombres BEM.
2. **JavaScript:** resolver primero los 4 hallazgos puntuales; después abordar los 205 `no-unused-vars` por feature, comprobando consumidores antes de retirar código y validando cada tanda con ESLint.
3. **CSS, por área:** abordar números mágicos y colores usando los reportes de valores compartidos como candidatos a tokens; revisar una carpeta o dominio por tanda, sin deduplicar automáticamente.
4. **CSS, mantenimiento:** tratar `!important`, complejidad de selectores, orden de variables/componentes y las declaraciones puntuales por archivo/área, preservando cascada y overrides responsive.
5. **HTML y cierre:** evaluar los 2 avisos según semántica; ejecutar las cuatro etapas al final. Markdown queda sin cambios mientras siga limpio.

Cada tanda debe limitarse a un área, revisar su diff y volver a ejecutar la etapa afectada antes de avanzar.
