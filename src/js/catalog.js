export async function loadMovieCatalog() {
    const response = await fetch('assets/catalog/manifest.json', { cache: 'no-store' });
    if (!response.ok) {
        throw new Error(`não consegui carregar assets/catalog/manifest.json: ${response.status}`);
    }

    window.MovieCatalog = await response.json();
}
