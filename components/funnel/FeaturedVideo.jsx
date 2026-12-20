export default function FeaturedVideo({ youtubeId, title }) {
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`}
      title={title}
      allow="encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: '720px',
        aspectRatio: '16 / 9',
        height: 'auto',
        margin: '0 auto 1.25rem',
        border: 0,
        borderRadius: '12px',
        background: '#000',
      }}
    />
  );
}
