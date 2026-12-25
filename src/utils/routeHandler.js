const handle = (work, message) => async (req, res) => {
  try {
    const data = await work(req);
    return res.json({ status: 200, message, data });
  } catch (error) {
    console.error(error);
    return res.json({
      status: error.status || 500,
      message: error.status ? error.message : "Internal server error",
    });
  }
};

module.exports = { handle };
