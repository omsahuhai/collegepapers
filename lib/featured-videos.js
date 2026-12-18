const featuredVideos = {
  'sagemmc/bca/3/AEC-01': {
    youtubeId: '7FxnAK4elhI',
    title: 'Environmental Studies exam revision video',
  },
};

export function getFeaturedVideo(institutionCode, offeringCode, semesterNumber, subjectCode) {
  return featuredVideos[[institutionCode, offeringCode, semesterNumber, subjectCode].join('/')] || null;
}
