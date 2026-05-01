const LogoLayout = {
    x: 18,
    y: 12,
    scale: 0.28,
    gly: {
        text: 'Gly',
        fontSize: 170,
    },
    tv: {
        text: 'TV+',
        x: 290,
        y: 150,
        fontSize: 166,
        kerning: -6,
        strokeWidth: 6,
    },
};

if (typeof module !== 'undefined') module.exports = LogoLayout;
if (typeof window !== 'undefined') window.LogoLayout = LogoLayout;
